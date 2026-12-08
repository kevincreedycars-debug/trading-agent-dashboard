// The recovered history's two bounds and its two coverage states.
//
// `--until` bounds the reads and `--cutoff` bounds the executions, and the difference is the whole point: the night's own
// snapshot was written minutes or hours before its 21:00 cutoff, so a record that stops at the snapshot cannot say whether a
// trade opened or closed in the gap. A read written after the cutoff states a window that includes it, which evidences the
// interval rather than assuming it quiet - and the executions the report counts still stop at the cutoff, so a close after
// 21:00 goes to the next night while the read that carries it stays the proof.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const recover = require("../scripts/recover-trade-history.js");

const CUTOFF = "2026-12-06T21:00:00Z";
const PERIOD_FROM = "2026-11-06T21:00:00Z";

test("the cutoff defaults to the newest read, and a cutoff later than the reads is refused", () => {
  const plain = recover.parseArgs(["--lane", "ftmo-1", "--until", CUTOFF, "--from", PERIOD_FROM]);
  assert.equal(plain.cutoff, CUTOFF, "one instant given bounds both the reads and the executions");
  assert.equal(plain.overshootHours, 12, "the walk keeps sampling one stride past the period's first instant");
  assert.equal(plain.maxStalenessMinutes, 90);
  const both = recover.parseArgs(["--lane", "ftmo-1", "--until", "2026-12-06T21:30:00Z", "--cutoff", CUTOFF, "--from", PERIOD_FROM]);
  assert.equal(both.cutoff, CUTOFF);
  assert.throws(
    () => recover.parseArgs(["--lane", "ftmo-1", "--until", "2026-12-06T20:00:00Z", "--cutoff", CUTOFF, "--from", PERIOD_FROM]),
    /is later than --until/
  );
});

test("a commit carrying a file older than itself is not a read of its own window", () => {
  // The publisher's repository holds commits written by other tools too, and two of 2026-12-06's carried a 3 November
  // snapshot under a 6 December date. Taken as a read, that states a window six weeks behind the read itself.
  const lag = recover.readLag({ to_ms: Date.parse("2026-11-03T13:10:20Z"), generated_utc: "2026-11-03T13:10:20Z" }, Date.parse("2026-12-06T20:47:14Z"), 90);
  assert.equal(lag.stale, true);
  assert.ok(lag.minutes > 40000);
  const real = recover.readLag({ to_ms: Date.parse("2026-12-06T20:40:21Z"), generated_utc: "2026-12-06T20:40:21Z" }, Date.parse("2026-12-06T20:40:58Z"), 90);
  assert.equal(real.stale, false, "a file written thirty-seven seconds before its commit is the read it claims to be");
});


test("the coverage separates the history's reach from the report's own window", () => {
  const cut = Date.parse(CUTOFF);
  const target = Date.parse(PERIOD_FROM);
  const read = (from, to, declared, rows) => ({ covers_from_ms: Date.parse(from), covers_to_ms: Date.parse(to), declared, rows });
  // Two reads whose windows meet exactly at the cutoff: the second was written twenty seconds after it, so the minutes
  // between them were read and the day's window is covered.
  const covered = recover.coverageOf([
    read("2026-11-06T09:00:00Z", "2026-12-06T20:00:00Z", 3, 3),
    read("2026-11-22T20:00:20Z", "2026-12-06T21:00:20Z", 3, 3)
  ], { targetMs: target, cutoffMs: cut, rows: [] });
  assert.equal(covered.reaches_target, true);
  assert.equal(covered.covers_cutoff, true);
  assert.equal(covered.cutoff_reads, 1, "one window includes the cutoff");
  assert.equal(covered.complete, true);
  assert.deepEqual(covered.window_holes, []);
  // The same history, read only to 20:00: its reach is whole and its own window is not - the two states this file keeps
  // apart, because a period can be stateable and still stop short of 21:00.
  const short = recover.coverageOf([read("2026-11-06T09:00:00Z", "2026-12-06T20:00:00Z", 3, 3)], { targetMs: target, cutoffMs: cut, rows: [] });
  assert.equal(short.complete, true, "the history's reach is not in question");
  assert.equal(short.covers_cutoff, false, "the report's window is");
  assert.equal(short.cutoff_reads, 0);
  // A hole between two reads is a hole in both claims, and it is named with the instants on each side.
  const holed = recover.coverageOf([
    read("2026-11-06T09:00:00Z", "2026-11-20T09:00:00Z", 1, 1),
    read("2026-11-25T09:00:00Z", "2026-12-06T21:00:20Z", 1, 1)
  ], { targetMs: target, cutoffMs: cut, rows: [] });
  assert.equal(holed.complete, false);
  assert.equal(holed.covers_cutoff, false);
  assert.equal(holed.window_holes.length, 1);
  assert.equal(new Date(holed.window_holes[0].from_ms).toISOString(), "2026-11-20T09:00:00.000Z");
});

test("the book the cutoff caught is rebuilt from the instants, and only from reads that reach the cutoff", () => {
  const cut = Date.parse(CUTOFF);
  const row = (id, opened, closed) => ({ position_id: id, symbol: "XAUUSD", opened: { time_utc: opened }, closed: { time_utc: closed } });
  const trades = [
    row(1, "2026-12-05T10:00:00Z", "2026-12-05T12:00:00Z"),   // closed inside the window: not open at the cutoff
    row(2, "2026-12-06T20:00:00Z", "2026-12-07T02:00:00Z")    // opened before the cutoff, closed after it: open at it
  ];
  const samples = [
    // A read written before the cutoff cannot speak for the book at it: its open positions are a historical book.
    { covers_from_ms: Date.parse("2026-11-26T08:00:00Z"), covers_to_ms: Date.parse("2026-12-06T08:00:00Z"), open_positions: [{ position_id: 9, symbol: "EURUSD", opened_utc: "2026-12-06T07:00:00Z" }] },
    // The read at the cutoff carries the position that is still open, and one that opened after the cutoff.
    { covers_from_ms: Date.parse("2026-11-22T21:00:00Z"), covers_to_ms: Date.parse("2026-12-06T21:00:20Z"), open_positions: [
      { position_id: 3, symbol: "BTCUSD", opened_utc: "2026-12-04T19:44:37Z" },
      { position_id: 4, symbol: "BTCUSD", opened_utc: "2026-12-06T21:32:25Z" }
    ] }
  ];
  const book = recover.openAtCutoffOf({ cutoffMs: cut, trades, laterCloses: [], samples });
  assert.deepEqual(book.positions.map(position => String(position.position_id)), ["3", "2"], "the still-open one, then the one that closed after the cutoff");
  assert.equal(book.positions.find(position => String(position.position_id) === "2").closed_after_cutoff, true);
  assert.equal(book.positions.find(position => String(position.position_id) === "3").closed_after_cutoff, false);
  assert.equal(book.reads, 1, "one sampled read states a window that includes the cutoff");
});

// The whole script against a real archive: a temporary git repository holding four reads, one stale commit and one close
// after the cutoff, run through `main` exactly as the nightly build runs it.
test("a run over an archive reads past the cutoff, counts no close after it, and names the commit it refused", { skip: !hasGit() }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "recover-history-"));
  try {
    const file = "data/live-trading.json";
    const trade = (id, closed) => ({
      position_id: id,
      symbol: "XAUUSD",
      side: "sell",
      volume: 0.01,
      price_open: 3700,
      price_close: 3690,
      stop_loss: 3710,
      profit: 10,
      commission: -0.1,
      swap: 0,
      net_profit: 9.9,
      magic: 20261004,
      comment: "l2l-rule-gold",
      opened: { time_utc: "2026-12-04T10:00:00Z" },
      closed: { time_utc: closed }
    });
    const position = id => ({
      ticket: id,
      symbol: "XAUUSD",
      side: "sell",
      volume: 0.01,
      magic: 20261004,
      comment: "l2l-rule-gold",
      opened: { time_utc: "2026-12-06T20:00:00Z" }
    });
    const snapshot = ({ generated, declared, rows, positions = [] }) => {
      const to = Date.parse(generated);
      return {
        schema_version: "live-trading-feed-v4",
        generated_at_utc: generated,
        account: { currency: "USD", balance: 10000, equity: 10000, positions_open: positions.length },
        positions,
        closed_trades: rows,
        history: {
          window_days: 14,
          from_utc: new Date(to - 14 * 86400000).toISOString(),
          to_utc: generated,
          closed_positions: declared
        }
      };
    };
    commit(dir, file, snapshot({ generated: "2026-11-10T08:00:00Z", declared: 1, rows: [trade(101, "2026-11-09T10:00:00Z")] }), "2026-11-10T08:00:05Z", "read one");
    commit(dir, file, snapshot({ generated: "2026-11-22T08:00:00Z", declared: 1, rows: [trade(102, "2026-11-15T10:00:00Z")] }), "2026-11-22T08:00:05Z", "read two");
    commit(dir, file, snapshot({ generated: "2026-12-06T08:00:00Z", declared: 1, rows: [trade(103, "2026-12-05T10:00:00Z")] }), "2026-12-06T08:00:05Z", "read three");
    // Another tool's commit over a copy of the file from 3 November: refused rather than merged.
    commit(dir, file, snapshot({ generated: "2026-11-03T13:10:20Z", declared: 1, rows: [trade(90, "2026-11-02T10:00:00Z")] }), "2026-12-06T08:59:00Z", "a commit over an old copy");
    commit(dir, file, snapshot({
      generated: "2026-12-06T21:00:20Z",
      declared: 2,
      rows: [trade(103, "2026-12-05T10:00:00Z"), trade(104, "2026-12-06T21:05:00Z")],
      positions: [position(201)]
    }), "2026-12-06T21:00:22Z", "the read at the cutoff");
    const doc = recover.main(["--lane", "ftmo-1", "--file", file, "--publisher", dir, "--until", "2026-12-06T21:30:00Z", "--cutoff", CUTOFF, "--from", PERIOD_FROM, "--dry"], () => {});
    assert.deepEqual(doc.trades.map(row => String(row.position_id)).sort(), ["101", "102", "103"], "every close inside the window, and no close after it");
    assert.equal(doc.after_cutoff.count, 1, "the close at 21:05 is written beside the rows, not among them");
    assert.equal(doc.after_cutoff.closes[0].closed_utc, "2026-12-06T21:05:00Z");
    assert.equal(doc.covers_cutoff, true);
    assert.equal(doc.complete, true);
    assert.equal(doc.report_coverage.complete, true);
    assert.equal(doc.report_coverage.reads, 1, "one sampled read states a window that includes the cutoff");
    assert.equal(doc.report_coverage.cutoff_utc, "2026-12-06T21:00:00.000Z");
    assert.equal(doc.stale_reads.length, 1, "the commit carrying the 3 November file is named, not merged");
    assert.equal(doc.stale_reads[0].commit.length, 40);
    assert.equal(doc.open_at_cutoff.count, 2, "the book the cutoff caught: one position from a row that closed after it, one from the read that still carries it");
    assert.deepEqual(doc.open_at_cutoff.positions.map(position => String(position.position_id)), ["104", "201"], "ordered by the instant each opened");
    assert.equal(doc.open_at_cutoff.positions[0].closed_after_cutoff, true, "the 21:05 close proves it was open at 21:00");
    assert.equal(doc.open_at_cutoff.positions[1].closed_after_cutoff, false);
    assert.equal(doc.conflicts.length, 0);
    // The same archive read only to 08:00, with the executions bounded ten minutes past it: the history reaches the period
    // and the report's window does not, and the reason names the newest read rather than calling the interval quiet.
    const short = recover.main(["--lane", "ftmo-1", "--file", file, "--publisher", dir, "--until", "2026-12-06T08:30:00Z", "--cutoff", "2026-12-06T08:10:00Z", "--from", PERIOD_FROM, "--dry"], () => {});
    assert.equal(short.complete, true);
    assert.equal(short.covers_cutoff, false);
    assert.equal(short.report_coverage.complete, false);
    assert.match(short.report_coverage.reason, /states its window to 2026-12-06T08:00:00\.000Z, before the cutoff/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function hasGit() {
  try {
    return spawnSync("git", ["--version"], { stdio: "ignore" }).status === 0;
  } catch {
    return false;
  }
}

function commit(dir, file, doc, at, message) {
  const target = path.join(dir, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify(doc, null, 2)}\n`, "utf8");
  const env = {
    ...process.env,
    GIT_AUTHOR_DATE: at,
    GIT_COMMITTER_DATE: at,
    GIT_AUTHOR_NAME: "test",
    GIT_AUTHOR_EMAIL: "test@example.com",
    GIT_COMMITTER_NAME: "test",
    GIT_COMMITTER_EMAIL: "test@example.com"
  };
  const git = args => {
    const result = spawnSync("git", args, { cwd: dir, env, encoding: "utf8" });
    if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${result.stderr || result.stdout}`);
    return result.stdout;
  };
  if (!fs.existsSync(path.join(dir, ".git"))) {
    git(["init", "-q"]);
    git(["config", "user.email", "test@example.com"]);
    git(["config", "user.name", "test"]);
  }
  git(["add", file]);
  git(["commit", "-q", "-m", message]);
}

