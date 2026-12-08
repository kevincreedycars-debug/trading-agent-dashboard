// A trade review's week, month and rolling 30 days reach further back than the snapshot the night was built from, and its
// last minutes reach further forward than it too.
//
//   node scripts/recover-trade-history.js --lane ftmo-1 --file data/live-trading.json \
//     --until 2026-12-06T21:30:00Z --cutoff 2026-12-06T21:00:00Z --from 2026-11-06T21:00:00Z \
//     --out reports/trade-review/2026-12-06/inputs/data/recovered/ftmo-1.json [--publisher <clone>] [--magic 20261004] [--dry]
//   [--stride-hours 12] [--max-snapshots 200] [--overshoot-hours 12] [--max-staleness-minutes 90]
//
// Two instants, not one. `--until` bounds the *reads* - the newest commit of the snapshot it samples - and `--cutoff` bounds
// the *executions*: a close at or after the cutoff belongs to the next reporting day and is written beside the rows rather
// than among them. The night's own snapshot was written minutes or hours before its cutoff, and a record that stops at the
// snapshot cannot say whether a trade opened or closed in the minutes between it and 21:00. A read written *after* the
// cutoff states a window that includes those minutes, so it can: it is evidence of the interval, not an estimate of it. That
// is why `--until` is set past the cutoff and `--cutoff` at it - the reads prove the window was read to its end, and no
// close after it is counted as the night's. What the later read carries of a position's floating profit is never used as the
// cutoff's valuation: only closes and the entry instants of the open book are read from it (`open_at_cutoff`).
//
// The bridge reads a bounded window of the account's history - `history.window_days`, fourteen days - and publishes it
// every five minutes. So the oldest close in a snapshot is that window's edge, not the account's first trade: the same
// count of closes appears two days running with a different oldest one, which is a truncation and not a quiet account.
//
// The publisher commits every snapshot, so an earlier commit still holds the closes this one has dropped. This reads those
// commits - the record's own rows, with their own fill, stop, amount and instants - and writes the union in one file a
// build can read with `--history`. Nothing is inferred: a span no surviving snapshot speaks for is stated as a gap, with
// the instants on each side of it, rather than counted as zero activity.
//
// It used to walk back one stated window at a time - the newest read, then the newest read before that read's own
// `history.from_utc` - which is sound only while every read holds every close its window covers. It does not: the bridge
// builds `closed_trades` for the window it just read, and a close can be missing from the read that lands next to it (the
// publisher's store trails its own writes), so the walk could step over a read that held a close the read it stepped to
// had already dropped, and the union lost that close. What replaces it is a systematic sample: the newest read the cutoff
// saw, then one read every `--stride-hours` back past the period's first instant, each read's own window a fortnight long
// so consecutive samples overlap by days. The samples' stated windows are then merged into the spans they speak for, and
// the file states those spans, the holes between them and whether the spans reach the period - so a reader can check the
// coverage rather than take the reach on trust.
//
// Two coverage states, kept apart because they are different claims. `complete` is the history: the sampled reads begin at
// or before the period's first instant and no stretch between that instant and the newest read sits behind no read at all -
// the state a week, a month or a rolling 30 days rests on. `report_coverage.complete` is the *report's* window: the same
// reach, and a read whose stated window includes the cutoff, so the minutes between the night's own snapshot and 21:00 were
// read rather than assumed quiet. A record can be complete as history and short of the cutoff (a build frozen at 19:20), and
// the earlier version of this file reported only the first, which is why the two are now written side by side.
//
// A commit can also carry a *stale* copy of the file. The publisher's repository holds commits written by other tools as
// well as the lanes' own publishes, and two of them on 2026-12-06 carried a 3 November snapshot under a 6 December commit
// date. Taken as a read, that states a window ending six weeks before the read that holds it, and would put a hole in the
// union that no read actually left. So a commit whose stated window ends more than `--max-staleness-minutes` before its own
// date is refused rather than merged, named in `stale_reads`, and the sample moves to the next older commit.
//
// It reads a read-only clone of the repository the host publishes to and calls no broker, no order function and no network.
const fs = require("node:fs");
const path = require("node:path");
const { execSync } = require("node:child_process");

const REPO_ROOT = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const options = {
    lane: null,
    file: "data/live-trading.json",
    until: null,
    cutoff: null,
    from: null,
    out: null,
    publisher: process.env.TRADE_REVIEW_PUBLISHER || "D:\\trading-agent-dashboard-codex",
    magic: 20261004,
    commentPrefix: "l2l-rule",
    maxSnapshots: 200,
    strideHours: 12,
    overshootHours: 12,
    maxStalenessMinutes: 90,
    dry: false
  };
  const take = (token, next) => {
    const value = next();
    if (value === undefined || String(value).startsWith("--")) throw new Error(`${token} needs a value.`);
    return String(value);
  };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    const next = () => argv[++index];
    switch (token) {
      case "--lane": options.lane = take(token, next); break;
      case "--file": options.file = take(token, next); break;
      case "--until": options.until = take(token, next); break;
      case "--cutoff": options.cutoff = take(token, next); break;
      case "--from": options.from = take(token, next); break;
      case "--out": options.out = take(token, next); break;
      case "--publisher": options.publisher = take(token, next); break;
      case "--magic": options.magic = Number(take(token, next)); break;
      case "--comment": options.commentPrefix = take(token, next); break;
      case "--max-snapshots": options.maxSnapshots = Number(take(token, next)); break;
      case "--stride-hours": options.strideHours = Number(take(token, next)); break;
      case "--overshoot-hours": options.overshootHours = Number(take(token, next)); break;
      case "--max-staleness-minutes": options.maxStalenessMinutes = Number(take(token, next)); break;
      case "--dry": options.dry = true; break;
      default: throw new Error(`${token} is not an option of this script.`);
    }
  }
  if (!options.lane) throw new Error("--lane names the account this history belongs to.");
  if (!/^\d{4}-\d{2}-\d{2}T/.test(options.until || "")) throw new Error("--until names the newest read to sample, as an ISO instant.");
  if (options.cutoff === null) options.cutoff = options.until;
  if (!/^\d{4}-\d{2}-\d{2}T/.test(options.cutoff)) throw new Error("--cutoff names the reporting cutoff the executions are bounded by, as an ISO instant.");
  if (!/^\d{4}-\d{2}-\d{2}T/.test(options.from || "")) throw new Error("--from names the period's first instant, as an ISO instant.");
  if (Date.parse(options.cutoff) > Date.parse(options.until)) throw new Error(`--cutoff ${options.cutoff} is later than --until ${options.until}: the reads are bounded by --until and the executions by --cutoff, so the cutoff cannot be the later of the two.`);
  if (!Number.isFinite(options.strideHours) || options.strideHours <= 0) throw new Error("--stride-hours names a positive number of hours between the reads sampled.");
  if (!Number.isFinite(options.overshootHours) || options.overshootHours < 0) throw new Error("--overshoot-hours names a number of hours, zero or more, to keep sampling past the period's first instant.");
  if (!Number.isFinite(options.maxSnapshots) || options.maxSnapshots < 1) throw new Error("--max-snapshots names a positive number of reads to sample.");
  if (!Number.isFinite(options.maxStalenessMinutes) || options.maxStalenessMinutes <= 0) throw new Error("--max-staleness-minutes names a positive number of minutes a commit may carry a file older than itself.");
  return options;
}

function git(publisher, args) {
  return execSync(`git ${args}`, { cwd: publisher, maxBuffer: 128 * 1024 * 1024 });
}

// Every commit that touched the file, newest first, with its own date: the archive states when it was written, which is
// the instant its own history window ends.
function commitsOf(publisher, file, until) {
  const out = git(publisher, `log --all --before=${until} --date=iso-strict --pretty=%H%x7c%ad -- "${file}"`).toString("utf8");
  return out.split("\n").filter(Boolean).map(line => {
    const [sha, at] = line.split("|");
    return { sha, at, ms: Date.parse(at) };
  }).filter(commit => Number.isFinite(commit.ms)).sort((a, b) => b.ms - a.ms);
}

function snapshotAt(publisher, commit, file) {
  const buffer = git(publisher, `show ${commit.sha}:${file}`);
  const doc = JSON.parse(buffer.toString("utf8"));
  const history = doc.history || {};
  return {
    sha: commit.sha,
    at: commit.at,
    at_ms: commit.ms,
    generated_utc: doc.generated_at_utc || null,
    window_days: Number.isFinite(Number(history.window_days)) ? Number(history.window_days) : null,
    from_utc: history.from_utc || null,
    from_ms: Date.parse(history.from_utc || ""),
    to_utc: history.to_utc || null,
    to_ms: Date.parse(history.to_utc || ""),
    // What the read says it holds, beside what it does hold: a read that states 63 closed positions and lists 62 has lost
    // one inside its own window, which is a hole in the record rather than a quiet stretch of it.
    declared: Number.isFinite(Number(history.closed_positions)) ? Number(history.closed_positions) : null,
    rows: Array.isArray(doc.closed_trades) ? doc.closed_trades : [],
    // The open book at the instant this read was written: a position's ticket and the instant it opened. The later read
    // proves a position was still open at the cutoff, and its entry instant proves it opened before the cutoff - which is
    // the whole of what reconstructs the book the cutoff caught. Its floating profit is not read: that is a valuation at
    // the read's own instant and is never the cutoff's.
    opens: (Array.isArray(doc.positions) ? doc.positions : []).map(row => ({
      position_id: row?.ticket ?? row?.position_id ?? null,
      symbol: row?.symbol || null,
      opened_utc: row?.opened?.time_utc || null,
      magic: row?.magic === undefined || row?.magic === null ? null : Number(row.magic),
      comment: row?.comment === undefined || row?.comment === null ? null : String(row.comment)
    })),
    account: doc.account || null
  };
}

// Whether a commit carries a read of *its own* window. A commit written by another tool over an older copy of the file
// states a window that ended long before the commit's date; merging it would date the record's coverage by a file the
// lane did not write, so it is refused, named, and the sample moves to the next older commit.
function readLag(snapshot, commitMs, maxStalenessMinutes) {
  const stated = Number.isFinite(snapshot.to_ms) ? snapshot.to_ms : Date.parse(snapshot.generated_utc || "");
  if (!Number.isFinite(stated)) return { stale: false, minutes: null, stated_to_ms: null };
  const minutes = Math.round((commitMs - stated) / 60000);
  return { stale: minutes > maxStalenessMinutes, minutes, stated_to_ms: stated };
}

// The spans the sampled reads speak for, merged, and the holes between them: consecutive samples overlap by design, so a
// hole means the archive has no read covering that stretch - a stretch the claim about the period may not cross.
function coverageOf(samples, { targetMs, cutoffMs, rows = [] } = {}) {
  const spans = samples
    .map(sample => ({ from: Number(sample.covers_from_ms), to: Number(sample.covers_to_ms) }))
    .filter(span => Number.isFinite(span.from) && Number.isFinite(span.to) && span.to > span.from)
    .sort((left, right) => left.from - right.from);
  const merged = [];
  for (const span of spans) {
    const last = merged[merged.length - 1];
    if (last && span.from <= last.to) last.to = Math.max(last.to, span.to);
    else merged.push({ from: span.from, to: span.to });
  }
  const holes = [];
  for (let index = 1; index < merged.length; index += 1) {
    if (merged[index].from > merged[index - 1].to) holes.push({ from_ms: merged[index - 1].to, to_ms: merged[index].from });
  }
  const coveredFrom = merged.length ? merged[0].from : null;
  const coveredTo = merged.length ? merged[merged.length - 1].to : null;
  // The holes a reader would fall into, asked twice because the two claims end in different places: the whole span the
  // reads speak for (the history), and the stretch to the reporting cutoff (the report's own window).
  const holesWithin = bound => (Number.isFinite(targetMs) && Number.isFinite(coveredTo)
    ? holes.filter(hole => hole.to_ms > targetMs && hole.from_ms < Math.min(coveredTo, Number.isFinite(bound) ? bound : coveredTo))
    : holes);
  const spanHoles = holesWithin(coveredTo);
  const windowHoles = holesWithin(cutoffMs);
  const mismatched = samples
    .filter(sample => Number.isFinite(Number(sample.declared)) && Number(sample.declared) !== Number(sample.rows))
    .map(sample => ({ commit: sample.commit, at: sample.at, declared: sample.declared, listed: sample.rows }));
  const closes = rows.map(row => Date.parse(row?.closed?.time_utc || "")).filter(Number.isFinite);
  const reachesTarget = Number.isFinite(targetMs) && Number.isFinite(coveredFrom) ? coveredFrom <= targetMs : false;
  // The reads whose own stated window includes the cutoff: what makes the minutes between the night's snapshot and 21:00
  // read rather than assumed. A read written after the cutoff states a window that reaches back over it, which is why the
  // proof is a count of windows and not the newest read's own date.
  const cutoffReads = Number.isFinite(cutoffMs)
    ? samples.filter(sample => Number.isFinite(Number(sample.covers_from_ms)) && Number.isFinite(Number(sample.covers_to_ms)) && Number(sample.covers_from_ms) <= cutoffMs && Number(sample.covers_to_ms) >= cutoffMs).length
    : 0;
  const coversCutoff = reachesTarget && Number.isFinite(cutoffMs) && Number.isFinite(coveredTo) && coveredTo >= cutoffMs && windowHoles.length === 0 && mismatched.length === 0;
  return {
    reads: samples.length,
    spans: merged,
    holes,
    window_holes: windowHoles,
    span_holes: spanHoles,
    cutoff_reads: cutoffReads,
    declared_mismatches: mismatched,
    oldest_close_ms: closes.length ? Math.min(...closes) : null,
    newest_close_ms: closes.length ? Math.max(...closes) : null,
    covered_from_ms: coveredFrom,
    covered_to_ms: coveredTo,
    reaches_target: reachesTarget,
    covers_cutoff: coversCutoff,
    complete: reachesTarget && spanHoles.length === 0 && mismatched.length === 0
  };
}

// The book the cutoff caught, from the instants rather than from a valuation. A position was open at the cutoff when its
// entry precedes it and no close does - whether this night's snapshot still carried it, or only a read written after the
// cutoff did. Both directions matter: a later read proves a position the snapshot carried was still open (and lists no close
// for it), and a row whose close is after the cutoff proves one was open at it even though the snapshot has dropped it.
// Floating money is deliberately absent: a read written after 21:00 has a floating value at its own instant, and this
// rebuild is the one place that figure must never be mistaken for the cutoff's.
function openAtCutoffOf({ cutoffMs, trades = [], laterCloses = [], samples = [] }) {
  const kept = new Map();
  const idOf = row => (row?.position_id === undefined || row?.position_id === null ? null : String(row.position_id));
  for (const row of trades.concat(laterCloses)) {
    const id = idOf(row);
    const openedMs = Date.parse(row?.opened?.time_utc || "");
    const closedMs = Date.parse(row?.closed?.time_utc || "");
    if (id === null || !Number.isFinite(openedMs) || openedMs >= cutoffMs) continue;
    if (Number.isFinite(closedMs) && closedMs < cutoffMs) continue;
    kept.set(id, {
      position_id: row.position_id,
      symbol: row.symbol || null,
      opened_utc: row.opened.time_utc,
      closed_after_cutoff: Number.isFinite(closedMs),
      closed_utc: Number.isFinite(closedMs) ? row.closed.time_utc : null
    });
  }
  // A position still open carries no close row at all, so the open book of a read written at or after the cutoff is the only
  // record of it. A read written *before* the cutoff cannot speak for the book at it - its open positions are a historical
  // book, most of which closed weeks earlier - so only reads whose stated window reaches the cutoff are used.
  const atCutoff = samples.filter(sample => Number.isFinite(Number(sample.covers_to_ms)) && Number(sample.covers_to_ms) >= cutoffMs);
  for (const sample of atCutoff) {
    for (const open of Array.isArray(sample.open_positions) ? sample.open_positions : []) {
      const id = open.position_id === undefined || open.position_id === null ? null : String(open.position_id);
      const openedMs = Date.parse(open.opened_utc || "");
      if (id === null || !Number.isFinite(openedMs) || openedMs >= cutoffMs) continue;
      if (kept.has(id)) continue;
      kept.set(id, {
        position_id: open.position_id,
        symbol: open.symbol || null,
        opened_utc: open.opened_utc,
        closed_after_cutoff: false,
        closed_utc: null
      });
    }
  }
  const positions = [...kept.values()].sort((left, right) => (Date.parse(left.opened_utc) || 0) - (Date.parse(right.opened_utc) || 0));
  return {
    count: positions.length,
    positions,
    // How many sampled reads state a window that includes the cutoff: the reads behind the reconstruction.
    reads: samples.filter(sample => Number.isFinite(Number(sample.covers_from_ms)) && Number.isFinite(Number(sample.covers_to_ms)) && Number(sample.covers_from_ms) <= cutoffMs && Number(sample.covers_to_ms) >= cutoffMs).length
  };
}

function main(argv = process.argv.slice(2), log = message => console.log(message)) {
  const options = parseArgs(argv);
  const targetFrom = Date.parse(options.from);
  const until = options.until;
  const commits = commitsOf(options.publisher, options.file, until);
  if (!commits.length) throw new Error(`the archive at ${options.publisher} holds no commit of ${options.file} before ${until}`);

  // A systematic sample rather than a walk: the newest read the cutoff saw, then one read every `--stride-hours` further
  // back, until a read's own window begins at or before the period's first instant, or the archive runs out. Consecutive
  // samples are half a day apart and each speaks for a fortnight, so an instant in the middle of a period a fortnight or
  // longer sits inside twenty-eight of their windows - a close the read nearest it had already dropped is still held by
  // the reads either side; the period's first hours sit inside the oldest read alone, which is why the union of every
  // read, and not the nearest one, is what the periods are counted from. This is what the window-by-window walk got
  // wrong: it stepped back by the window a read *stated* rather than by the rows it held, so a read whose rows stopped
  // early ended the reach early and the closes between that point and the next sample were lost - which is exactly how a
  // close from 7 November went missing from a record that read the 5th and the 22nd. The walk also does not stop at the
  // first read that reaches the period's first instant: it keeps going for `--overshoot-hours` (one stride by default), so
  // the period's first hours sit inside two reads' windows rather than in the oldest one alone. A read whose rows trail its
  // own stated window is the publisher's normal lag, and on 2026-12-05 it lost one close at the window's first edge when
  // the sample that covered it was the only one covering it.
  const snapshots = [];
  const samples = [];
  const staleReads = [];
  const rowsByPosition = new Map();
  const order = [];
  const conflicts = [];
  const strideMs = options.strideHours * 3600000;
  const cutoffMs = Date.parse(options.cutoff);
  let index = 0;
  let instant = Date.parse(until);
  while (snapshots.length < options.maxSnapshots) {
    while (index < commits.length && commits[index].ms > instant) index += 1;
    if (index >= commits.length) break;
    const candidate = commits[index];
    const snapshot = snapshotAt(options.publisher, candidate, options.file);
    // A commit carrying a file older than itself is not a read of this window: it is another tool's write over an old
    // copy. It is named and skipped, and the sample stays where it was so the next older commit is tried.
    const lag = readLag(snapshot, candidate.ms, options.maxStalenessMinutes);
    if (lag.stale) {
      staleReads.push({ commit: snapshot.sha, at: snapshot.at, stated_to_utc: Number.isFinite(lag.stated_to_ms) ? new Date(lag.stated_to_ms).toISOString() : null, minutes_behind: lag.minutes });
      index += 1;
      continue;
    }
    const rowCloses = snapshot.rows.map(row => Date.parse(row?.closed?.time_utc || "")).filter(Number.isFinite);
    // What this read speaks for: the window it says it read, and where it states none, the oldest close it lists. Its end is
    // the instant it says it read to, and failing that the instant it was committed.
    const coversFrom = Number.isFinite(snapshot.from_ms) ? snapshot.from_ms : (rowCloses.length ? Math.min(...rowCloses) : null);
    const coversTo = Number.isFinite(snapshot.to_ms) ? snapshot.to_ms : candidate.ms;
    // The open book this read carried, over the same magic and comment prefix the closes are filtered by. A read that states
    // neither field is this lane's own file, so its positions are this lane's.
    const opens = snapshot.opens.filter(row => (row.magic === null || Number(row.magic) === Number(options.magic)) && (row.comment === null || row.comment.startsWith(options.commentPrefix)));
    snapshots.push({
      commit: snapshot.sha,
      at: snapshot.at,
      generated_utc: snapshot.generated_utc,
      window_days: snapshot.window_days,
      from_utc: snapshot.from_utc,
      to_utc: snapshot.to_utc,
      declared_closed: snapshot.declared,
      closed_trades: snapshot.rows.length,
      open_positions: opens.length
    });
    samples.push({
      commit: snapshot.sha,
      at: snapshot.at,
      covers_from_ms: coversFrom,
      covers_to_ms: coversTo,
      declared: snapshot.declared,
      rows: snapshot.rows.length,
      open_positions: opens.map(row => ({ position_id: row.position_id, symbol: row.symbol, opened_utc: row.opened_utc }))
    });
    for (const row of snapshot.rows) {
      if (!row || Number(row.magic) !== Number(options.magic) || !String(row.comment || "").startsWith(options.commentPrefix)) continue;
      const key = row.position_id === undefined || row.position_id === null ? null : String(row.position_id);
      if (key === null) continue;
      if (rowsByPosition.has(key)) {
        // A close held by two snapshots is the same close: the amounts and the stop must agree, and where they do not the
        // difference is stated rather than resolved silently in favour of the newer read.
        const kept = rowsByPosition.get(key);
        for (const field of ["net_profit", "profit", "price_open", "price_close", "stop_loss", "volume"]) {
          const before = Number(kept[field]);
          const after = Number(row[field]);
          if (Number.isFinite(before) && Number.isFinite(after) && Math.abs(before - after) > 1e-9) {
            conflicts.push({ position_id: key, field, kept: kept[field], later: row[field], kept_from: kept.recovered_from, later_from: snapshot.sha });
          }
        }
        continue;
      }
      rowsByPosition.set(key, { ...row, recovered_from: snapshot.sha });
      order.push(key);
    }
    if (Number.isFinite(coversFrom) && coversFrom <= targetFrom - options.overshootHours * 3600000) break;
    // One stride further back. The pointer then advances past every commit newer than that instant, so the sample is the
    // newest read written at or before it - the read a nightly chain would have used, only every half day.
    instant = candidate.ms - strideMs;
  }


  const all = order.map(key => rowsByPosition.get(key));
  // The cutoff bounds the executions, not the reads: a close at or after it is the next reporting day's, written beside the
  // rows so nothing downstream can count it as this night's, while the read carrying it still evidences that the window was
  // read to its end. A row that states no close instant stays among the trades, as it always was: the period filter is where
  // an undated row is decided, not here.
  const closeMsOf = row => Date.parse(row?.closed?.time_utc || "");
  const trades = all.filter(row => {
    const ms = closeMsOf(row);
    return !Number.isFinite(ms) || ms < cutoffMs;
  });
  const laterCloses = all.filter(row => {
    const ms = closeMsOf(row);
    return Number.isFinite(ms) && ms >= cutoffMs;
  });
  const coverage = coverageOf(samples, { targetMs: targetFrom, cutoffMs, rows: trades });
  const iso = value => (Number.isFinite(Number(value)) ? new Date(Number(value)).toISOString() : null);
  const coverageReason = coverage.complete
    ? null
    : !Number.isFinite(coverage.covered_from_ms)
      ? "the archive holds no read that speaks for this period"
      : coverage.covered_from_ms > targetFrom
        ? `the reads sampled begin ${iso(coverage.covered_from_ms)}, after the period opens`
        : coverage.declared_mismatches.length
          ? `${coverage.declared_mismatches.length} read${coverage.declared_mismatches.length === 1 ? "" : "s"} lists fewer closes than it states it holds`
          : `${coverage.span_holes.length} stretch${coverage.span_holes.length === 1 ? "es" : ""} of the span the reads cover has no read behind it`;
  // The report's own coverage, stated apart from the history's: the same reach, and the second half of the claim is that a
  // read whose stated window includes the cutoff exists - so the minutes the night's snapshot stopped short of were read,
  // not assumed quiet.
  const reportComplete = coverage.covers_cutoff;
  const reportReason = reportComplete
    ? null
    : !Number.isFinite(coverage.covered_from_ms)
      ? "the archive holds no read that speaks for this period"
      : coverage.covered_from_ms > targetFrom
        ? `the reads sampled begin ${iso(coverage.covered_from_ms)}, after the period opens`
        : !Number.isFinite(coverage.covered_to_ms) || coverage.covered_to_ms < cutoffMs
          ? `the newest read sampled states its window to ${iso(coverage.covered_to_ms) || "an unstated instant"}, before the cutoff ${options.cutoff}`
          : coverage.declared_mismatches.length
            ? `${coverage.declared_mismatches.length} read${coverage.declared_mismatches.length === 1 ? "" : "s"} lists fewer closes than it states it holds`
            : `${coverage.window_holes.length} stretch${coverage.window_holes.length === 1 ? "es" : ""} of the period has no read behind it`;
  const openAtCutoff = openAtCutoffOf({ cutoffMs, trades, laterCloses, samples });
  const doc = {
    schema_version: 3,
    lane: options.lane,
    source: {
      publisher: options.publisher,
      file: options.file,
      method: "git log/show over a read-only clone of the publisher: one read every stride back from the newest instant given, their rows unioned, their stated windows merged into the spans they cover",
      stride_hours: options.strideHours,
      magic: options.magic,
      comment_prefix: options.commentPrefix,
      max_staleness_minutes: options.maxStalenessMinutes,
      archive_first_commit_utc: commits.length ? commits[commits.length - 1].at : null
    },
    target_from_utc: options.from,
    target_from_ms: targetFrom,
    // The two bounds this file was read with, stated in it: the newest read sampled, and the instant the executions stop at.
    until_utc: iso(Date.parse(until)),
    cutoff_utc: iso(cutoffMs),
    cutoff_ms: cutoffMs,
    rows_to_utc: iso(cutoffMs),
    covered_from_utc: iso(coverage.covered_from_ms),
    covered_from_ms: coverage.covered_from_ms,
    covered_to_utc: iso(coverage.covered_to_ms) || until,
    covered_to_ms: coverage.covered_to_ms,
    reaches_target: coverage.reaches_target,
    complete: coverage.complete,
    coverage_reason: coverageReason,
    covers_cutoff: coverage.covers_cutoff,
    report_coverage: {
      cutoff_utc: iso(cutoffMs),
      complete: reportComplete,
      reason: reportReason,
      reads: coverage.cutoff_reads,
      covered_to_utc: iso(coverage.covered_to_ms)
    },
    window_days: snapshots.length ? snapshots[0].window_days : null,
    snapshots,
    samples,
    stale_reads: staleReads,
    coverage: {
      reads: coverage.reads,
      spans: coverage.spans.map(span => ({ from_utc: iso(span.from), to_utc: iso(span.to) })),
      holes: coverage.holes.map(hole => ({ from_utc: iso(hole.from_ms), to_utc: iso(hole.to_ms) })),
      window_holes: coverage.window_holes.map(hole => ({ from_utc: iso(hole.from_ms), to_utc: iso(hole.to_ms) })),
      cutoff_reads: coverage.cutoff_reads,
      declared_mismatches: coverage.declared_mismatches,
      rows: {
        count: trades.length,
        oldest_close_utc: iso(coverage.oldest_close_ms),
        newest_close_utc: iso(coverage.newest_close_ms),
        reaches_target: Number.isFinite(coverage.oldest_close_ms) ? coverage.oldest_close_ms <= targetFrom : false
      }
    },
    // The book the cutoff caught, reconstructed from the entry instants and the closes the reads evidence: a position whose
    // entry precedes the cutoff and whose close does not was open at it, whether this night's snapshot still carried it or
    // only a later read did. Its money is not here - no read valued it at 21:00 unless one was written then.
    open_at_cutoff: openAtCutoff,
    // Closes the reads hold but the report does not count: they happened at or after the cutoff, so they belong to the next
    // night. Written down rather than dropped, because a read that holds one is still proof the interval before it was read.
    after_cutoff: {
      count: laterCloses.length,
      closes: laterCloses.map(row => ({
        position_id: row.position_id,
        closed_utc: row?.closed?.time_utc || null,
        net_profit: Number.isFinite(Number(row.net_profit)) ? Number(row.net_profit) : null,
        recovered_from: row.recovered_from || null
      }))
    },
    trades,
    oldest_close_utc: iso(coverage.oldest_close_ms),
    newest_close_utc: iso(coverage.newest_close_ms),
    conflicts
  };
  const quiet = coverage.oldest_close_ms !== null && Number.isFinite(targetFrom) && coverage.oldest_close_ms > targetFrom;
  log(`${options.lane}: ${trades.length} closes over ${snapshots.length} sampled read${snapshots.length === 1 ? "" : "s"}, the reads covering ${doc.covered_from_utc || "an unstated start"} to ${doc.covered_to_utc}${doc.reaches_target ? ", which reaches the period's first instant" : `, which does NOT reach ${options.from}`}${coverage.complete ? " with no hole between them" : ` (${coverageReason})`}${quiet ? `; the oldest close held is ${doc.oldest_close_utc}, so the days before it were read and found quiet` : ""}${conflicts.length ? `; ${conflicts.length} field${conflicts.length === 1 ? "" : "s"} revised between reads` : ""}; ${coverage.cutoff_reads} read${coverage.cutoff_reads === 1 ? "" : "s"} state a window including the cutoff ${options.cutoff}${reportComplete ? ", so the report's window is covered to it" : `, but the report's window is NOT covered (${reportReason})`}${staleReads.length ? `; ${staleReads.length} commit${staleReads.length === 1 ? "" : "s"} carrying an older file refused` : ""}`);
  if (options.dry) return doc;
  if (!options.out) throw new Error("--out names the file to write, or --dry to only report.");
  const outPath = path.isAbsolute(options.out) ? options.out : path.resolve(REPO_ROOT, options.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(doc, null, 2)}\n`, "utf8");
  log(`written to ${outPath}`);
  return doc;
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`nothing was recovered: ${error.message}`);
    process.exit(1);
  }
}

module.exports = { main, parseArgs, commitsOf, snapshotAt, readLag, coverageOf, openAtCutoffOf };

