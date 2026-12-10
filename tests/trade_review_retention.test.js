// The reporting retention: what survives a trader's state file being replaced, and what the review says about it.
//
// The trader writes one cumulative state file per lane and replaces it whole on every tick. A restart, a fresh file or a
// shorter one after a crash takes the placement rows, the stop amendments and the cancellations with it - and nothing in
// the publisher's git history holds those, because the publisher commits snapshots, not the trader's own rows. So the
// wrapper keeps an append-only copy and reads the merge. These tests hold the merge's arithmetic: identity, union,
// newest-wins, and the continuity finding that a live file came back shorter than the one before it.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const retention = require("../scripts/retain-trade-review-state.js");

function workdir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-retention-"));
}

function placement(order, placedAt, over = {}) {
  return {
    symbol: "BTCUSD",
    asset: "BTC",
    side: "long",
    signal_time_utc: placedAt,
    level: 49650.64,
    entry: 49650.64,
    stop: 49360.68,
    target: 51106.52,
    risk: 289.96,
    r_multiple: 5,
    comment: "l2l-rule-btc",
    event: "fresh-entry",
    sent: true,
    placed: true,
    refused: false,
    order_ticket: order,
    placed_at_utc: placedAt,
    ...over
  };
}

function move(ticket, at, to, over = {}) {
  return { ticket, symbol: "BTCUSD", side: "long", entry: 49650.64, held_stop: 49360.68, new_stop: to, decision: "move", sent: true, moved: true, retcode_name: "TRADE_RETCODE_DONE", moved_at_utc: at, ...over };
}

function closeRow(ticket, at, over = {}) {
  return { ticket, symbol: "XAUUSD", asset: "GOLD", side: "short", volume: 0.01, entry: 3797.41, profit: 0.35, decision: "close", sent: true, closed: true, refused: false, planned: false, retcode_name: "TRADE_RETCODE_DONE", closed_at_utc: at, ...over };
}


test("a state file that comes back shorter keeps every row it held, and the loss is stated", () => {
  const dir = workdir();
  const stateA = path.join(dir, "state-a.json");
  const stateB = path.join(dir, "state-b.json");
  const archive = path.join(dir, "archive");
  // The file as the trader wrote it after three placements and two amendments.
  fs.writeFileSync(stateA, JSON.stringify({
    placements: [placement(1, "2026-12-09T10:00:00Z"), placement(2, "2026-12-09T11:00:00Z"), placement(3, "2026-12-09T12:00:00Z")],
    moves: [move(1, "2026-12-09T10:30:00Z", 49400), move(1, "2026-12-09T11:30:00Z", 49500)],
    retired: [{ ticket: 1, retired_at_utc: "2026-12-09T13:00:00Z" }]
  }), "utf8");
  const first = retention.mergeLane({ lane: "ftmo-3", statePath: stateA, archiveDir: path.join(archive, "ftmo-3"), now: new Date("2026-12-09T14:00:00Z") });
  assert.equal(first.retained.placements.length, 3);
  assert.equal(first.retained.retained.regressions.length, 0, "the first snapshot has nothing to fall from");
  assert.equal(first.retained.retained.rows.placements, 3);

  // The file as a replaced one would have it: the oldest placement is gone.
  fs.writeFileSync(stateB, JSON.stringify({
    placements: [placement(2, "2026-12-09T11:00:00Z"), placement(3, "2026-12-09T12:00:00Z")],
    moves: [move(1, "2026-12-09T10:30:00Z", 49400), move(1, "2026-12-09T11:30:00Z", 49500), move(2, "2026-12-09T12:30:00Z", 49700)],
    retired: [{ ticket: 1, retired_at_utc: "2026-12-09T13:00:00Z" }]
  }), "utf8");
  const second = retention.mergeLane({ lane: "ftmo-3", statePath: stateB, archiveDir: path.join(archive, "ftmo-3"), now: new Date("2026-12-09T15:00:00Z") });

  // Every placement survives: two from the live file and the dropped one from the archive.
  assert.equal(second.retained.placements.length, 3);
  assert.deepEqual(second.retained.placements.map(row => row.order_ticket).sort(), [1, 2, 3]);
  assert.equal(second.retained.moves.length, 3);
  const placements = second.retained.retained.continuity.find(entry => entry.slice === "placements");
  assert.equal(placements.rows, 3, "the merge holds three");
  assert.equal(placements.live_rows, 2, "the file holds two");
  assert.equal(placements.previous_rows, 3);
  assert.equal(placements.regression, true, "and the fall is the finding");
  assert.equal(second.retained.retained.regressions.includes("placements"), true);
  const amendment = second.retained.retained.continuity.find(entry => entry.slice === "moves");
  assert.equal(amendment.regression, false, "an amendment that was added is not a loss");
  assert.equal(amendment.live_rows, 3);
  // The retained file is on disk beside the snapshots, with both of them named.
  assert.equal(fs.existsSync(second.mergedPath), true);
  assert.equal(fs.existsSync(first.snapshotPath), true);
  assert.equal(second.retained.retained.snapshots, 2);
});


test("the live file wins a row both hold, and a row only the archive holds says so", () => {
  const dir = workdir();
  const archive = path.join(dir, "archive");
  const early = path.join(dir, "early.json");
  const late = path.join(dir, "late.json");
  fs.writeFileSync(early, JSON.stringify({
    placements: [placement(7, "2026-12-09T10:00:00Z")],
    moves: [move(7, "2026-12-09T10:30:00Z", 49400)]
  }), "utf8");
  retention.mergeLane({ lane: "ftmo-3", statePath: early, archiveDir: path.join(archive, "ftmo-3"), now: new Date("2026-12-09T14:00:00Z") });
  fs.writeFileSync(late, JSON.stringify({
    placements: [],
    moves: [move(7, "2026-12-09T10:30:00Z", 49400), move(7, "2026-12-09T11:30:00Z", 49500)]
  }), "utf8");
  const merged = retention.mergeLane({ lane: "ftmo-3", statePath: late, archiveDir: path.join(archive, "ftmo-3"), now: new Date("2026-12-09T15:00:00Z") });
  assert.equal(merged.retained.placements.length, 1, "the placement only the archive holds is kept");
  assert.equal(merged.retained.retained.continuity.find(entry => entry.slice === "placements").rows_only_in_archive, 1);
  // Two move rows, not three: the identity is the ticket and the instant, so the archive's copy of the live amendment is
  // the same event rather than a second one.
  assert.equal(merged.retained.moves.length, 2);
  assert.equal(merged.retained.retained.continuity.find(entry => entry.slice === "moves").rows_only_in_archive, 0);
});

test("a lane whose state file is absent is a stated gap, not an empty state", () => {
  const dir = workdir();
  const missing = path.join(dir, "not-there.json");
  const code = retention.main(["--lane", "ftmo-2", "--state", missing, "--archive", path.join(dir, "archive")]);
  assert.equal(code, 0, "the wrapper's run is not failed by one lane's missing file");
  assert.equal(fs.existsSync(path.join(dir, "archive")), false, "and nothing is invented for it");
});

test("a ring buffer's repeated rows are folded once, and every distinct event in it survives", () => {
  // The trader keeps each of these arrays at 200 rows and writes the same event many times over: the 9 December state held
  // 200 closes that were two events, and 200 placements that were 194. The archive keeps every event once, so the merged
  // file must hold the 194 and the 2 - not the 200 and not 1.
  const dir = workdir();
  const statePath = path.join(dir, "state.json");
  const repeats = (row, times) => Array.from({ length: times }, () => ({ ...row }));
  fs.writeFileSync(statePath, JSON.stringify({
    placements: repeats(placement(1, "2026-12-09T10:00:00Z"), 100)
      .concat(repeats(placement(2, "2026-12-09T11:00:00Z"), 60))
      .concat(repeats(placement(3, "2026-12-09T12:00:00Z"), 40)),
    closes: repeats(closeRow(311490400, "2026-12-09T10:00:00Z"), 100)
      .concat(repeats(closeRow(311490401, "2026-12-09T11:00:00Z"), 100))
  }), "utf8");
  const { retained } = retention.mergeLane({ lane: "ftmo-1", statePath, archiveDir: path.join(dir, "archive", "ftmo-1"), now: new Date("2026-12-09T22:00:00Z") });
  assert.equal(retained.placements.length, 3, "three distinct placements");
  assert.equal(retained.closes.length, 2, "two distinct closes");
  const placements = retained.retained.continuity.find(entry => entry.slice === "placements");
  assert.equal(placements.live_rows, 200, "the ring buffer still holds 200 rows");
  assert.equal(placements.rows, 3);
  assert.equal(placements.rows_read, 400, "the snapshot and the live file are both read");
  assert.equal(placements.repeats, 397, "and the 397 repeats are counted rather than silently dropped");
  assert.equal(placements.regression, false, "a ring buffer at its cap is not a state file losing rows");
  // A close whose ticket and instant are both absent is identified by its content, so two such rows are two events rather
  // than one key built from two empty parts.
  fs.writeFileSync(path.join(dir, "anonymous.json"), JSON.stringify({ closes: [{ decision: "close", profit: 1 }, { decision: "close", profit: 2 }] }), "utf8");
  const second = retention.mergeLane({ lane: "ftmo-2", statePath: path.join(dir, "anonymous.json"), archiveDir: path.join(dir, "archive", "ftmo-2"), now: new Date("2026-12-09T22:00:00Z") });
  assert.equal(second.retained.closes.length, 2, "a row with no identity fields is kept as its own event");
});
