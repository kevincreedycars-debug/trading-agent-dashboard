// Retain the reporting half of each lane's trader state, so a state file that is replaced - or rewritten from nothing by a
// restarted trader - cannot take the night's placements, stop amendments and fills with it.
//
// Why this exists: the trader writes one cumulative state file per lane and replaces it whole on every tick. The publisher's
// git history keeps every *published* snapshot, and `scripts/recover-trade-history.js` rebuilds each lane's closed trades
// from it, so fills and money survive a lost state file. Nothing else does: the placement rows (the instant each entry was
// placed, and the order ticket that became it), the stop `moves` (each accepted amendment with the instant it took effect),
// the cancellations and the retired cycles exist only in that file. A wall-clock age on the file proves neither that it
// still holds every event nor that no amendment was made, so this script keeps an append-only copy of those rows beside the
// reviews and merges them back, newest-wins, into one retained file the builder reads.
//
// What it does, per lane, on each run:
//   1. reads the lane's live state and writes an immutable snapshot of the reporting rows under <archive>/<lane>/;
//   2. merges every snapshot in that folder with the live state, keyed by the row's own identity (an order ticket, a
//      placement's signal instant, an amendment's ticket and instant, a close's ticket and instant). A row the live file
//      still holds is the live row; a row only an older snapshot holds is kept, and the merge counts them;
//   3. checks continuity: the row counts and the newest instant of each slice against the previous snapshot. A count that
//      fell is reported as a regression rather than assumed away, and the merged file still holds the rows;
//   4. writes <archive>/<lane>/retained.json - the same shape as a state file, plus a `retained` block naming the snapshots,
//      the counts, the continuity and how many rows only the archive still holds.
//
// It reads and writes JSON only: no broker, no order function, no network, and no decision about a trade.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

// The slices of a state file the review reads. A slice the live file does not carry is left out of the merge rather than
// written as an empty list, so a lane whose trader has no `cancellations` never looks like a lane whose cancellations were
// lost.
const SLICES = ["placements", "moves", "cancellations", "closes", "retired"];
const STAMPS = {
  placements: "placed_at_utc",
  moves: "moved_at_utc",
  cancellations: "cancelled_at_utc",
  closes: "closed_at_utc",
  retired: "retired_at_utc"
};

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

// A row's identity, on its own fields. Two rows are the same event when these agree; nothing here is a guess about what the
// row means, only about which event it is. A row whose identity fields are all empty - an older trader's row shape, before a
// field it now writes existed - is identified by its content instead, because a key built from empty parts is the same key
// for every such row and would fold a hundred distinct events into one. That fold is a loss, and this file exists to stop
// losses.
function identityOf(slice, row) {
  if (!row || typeof row !== "object") return JSON.stringify(row);
  const text = value => (value === undefined || value === null ? "" : String(value));
  const content = () => `row:${crypto.createHash("sha1").update(JSON.stringify(row)).digest("hex")}`;
  const stated = key => key.replace(/\|/g, "").length > 0;
  if (slice === "placements") {
    if (text(row.order_ticket)) return `order:${text(row.order_ticket)}`;
    const key = `${text(row.symbol)}|${text(row.signal_time_utc)}|${text(row.comment)}|${text(row.placed_at_utc)}`;
    return stated(key) ? `placement:${key}` : content();
  }
  if (slice === "moves") {
    const key = `${text(row.ticket)}|${text(row.moved_at_utc)}|${text(row.new_stop)}`;
    return stated(key) ? `move:${key}` : content();
  }
  if (slice === "cancellations") {
    if (text(row.order_ticket)) return `cancel:order:${text(row.order_ticket)}`;
    const key = `${text(row.symbol)}|${text(row.signal_time_utc)}|${text(row.cancelled_at_utc)}`;
    return stated(key) ? `cancel:${key}` : content();
  }
  if (slice === "closes") {
    const key = `${text(row.ticket ?? row.position_id)}|${text(row.closed_at_utc)}`;
    return stated(key) ? `close:${key}` : content();
  }
  return content();
}

function newestOf(slice, rows) {
  const field = STAMPS[slice];
  const stamps = (Array.isArray(rows) ? rows : []).map(row => Date.parse((row && row[field]) || "")).filter(Number.isFinite);
  return stamps.length ? new Date(Math.max(...stamps)).toISOString() : null;
}

function slicesOf(doc) {
  const out = {};
  for (const slice of SLICES) {
    if (Array.isArray(doc && doc[slice])) out[slice] = doc[slice];
  }
  return out;
}

// The capture log's rows, when the five-minute capture has been running beside the evening build. They are the folder's
// oldest evidence - a row is written the first time it is seen - so they are merged before the snapshots and the live file,
// and a row the state file has since rolled away is still in the review because of them. A torn line is skipped here and
// counted by the capture's own status, which is where a capture failure belongs.
function captureEventsFor(archiveDir) {
  const file = path.join(archiveDir, "capture", "events.jsonl");
  const out = { rowsBySlice: {}, events: 0, file };
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    let doc = null;
    try {
      doc = JSON.parse(line);
    } catch {
      continue;
    }
    if (!doc || !SLICES.includes(doc.slice) || !doc.row) continue;
    out.events += 1;
    (out.rowsBySlice[doc.slice] || (out.rowsBySlice[doc.slice] = [])).push(doc.row);
  }
  return out;
}

// What the capture last said about this lane, in the review's own words: its cadence, whether the state file was read, the
// journal's chain, and every finding it raised. The evening run states these rather than the review calling a quiet night a
// complete one.
function captureStatusFor(archiveDir) {
  const file = path.join(archiveDir, "capture", "status.json");
  if (!fs.existsSync(file)) return null;
  let status = null;
  try {
    status = readJson(file);
  } catch {
    return { path: file, readable: false };
  }
  const journal = status.journal || null;
  return {
    path: file,
    taken_at_utc: status.taken_at_utc || null,
    cadence_seconds: status.cadence_seconds || null,
    ok: Boolean(status.ok),
    absent: Boolean(status.absent),
    failed: Boolean(status.failed),
    error: status.error || null,
    state_age_seconds: status.state && Number.isFinite(Number(status.state.age_seconds)) ? Number(status.state.age_seconds) : null,
    journal: journal
      ? {
        path: journal.path || null,
        offset: journal.offset,
        size: journal.size,
        chunks: journal.chunks,
        actions: journal.actions || {},
        first_line_utc: journal.first_line_utc || null,
        last_line_utc: journal.last_line_utc || null,
        resets: journal.resets
      }
      : null,
    findings: Array.isArray(status.findings) ? status.findings.map(finding => finding.kind) : []
  };
}

// The archive's snapshots, oldest first, and the live file last: the merge is oldest to newest so that the newest reading of
// a row is the one kept.
function archiveSnapshots(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter(name => /^\d{4}-\d{2}-\d{2}T[\d-]+Z(-[0-9a-f]+)?\.json$/.test(name))
    .sort()
    .map(name => ({ name, path: path.join(dir, name), doc: readJson(path.join(dir, name)) }));
}

function mergeLane({ lane, statePath, archiveDir, now = new Date() }) {
  fs.mkdirSync(archiveDir, { recursive: true });
  const live = readJson(statePath);
  const liveSlices = slicesOf(live);
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  let snapshotPath = path.join(archiveDir, `${stamp}.json`);
  // Two runs in the same second: keep both. The identity of a snapshot is its content, not its clock.
  if (fs.existsSync(snapshotPath)) {
    const hash = crypto.createHash("sha1").update(JSON.stringify(liveSlices)).digest("hex").slice(0, 8);
    snapshotPath = path.join(archiveDir, `${stamp}-${hash}.json`);
  }
  // The snapshot is written before the merge, so a run that dies while merging still leaves the night's rows on disk.
  const snapshot = {
    schema_version: "trade-review-state-snapshot-v1",
    lane,
    taken_at_utc: now.toISOString(),
    source_path: statePath,
    source_sha256: sha256(statePath),
    rows: Object.fromEntries(SLICES.filter(slice => liveSlices[slice]).map(slice => [slice, liveSlices[slice].length])),
    newest: Object.fromEntries(SLICES.filter(slice => liveSlices[slice]).map(slice => [slice, newestOf(slice, liveSlices[slice])])),
    state: liveSlices
  };
  fs.writeFileSync(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");

  const snapshots = archiveSnapshots(archiveDir);
  const captureEvents = captureEventsFor(archiveDir);
  const captureStatus = captureStatusFor(archiveDir);
  const merged = {};
  const onlyInArchive = {};
  const rowsRead = {};
  const rowsFromCapture = {};
  for (const slice of SLICES) {
    const rows = new Map();
    let read = 0;
    // The capture log first: it is the oldest reading this folder holds, and a row it logged is a row the state file held at
    // some instant even if neither the snapshots nor the live file holds it now.
    for (const row of captureEvents.rowsBySlice[slice] || []) {
      rows.set(identityOf(slice, row), { row, from: "capture" });
      read += 1;
    }
    rowsFromCapture[slice] = rows.size;
    for (const entry of snapshots) {
      const list = entry.doc && entry.doc.state && Array.isArray(entry.doc.state[slice]) ? entry.doc.state[slice] : [];
      for (const row of list) { rows.set(identityOf(slice, row), { row, from: entry.name }); read += 1; }
    }
    for (const row of liveSlices[slice] || []) { rows.set(identityOf(slice, row), { row, from: "live" }); read += 1; }
    merged[slice] = [...rows.values()].map(entry => entry.row);
    onlyInArchive[slice] = [...rows.values()].filter(entry => entry.from !== "live").length;
    rowsRead[slice] = read;
  }

  // Continuity: the newest snapshot before this run is the prior reading, and each slice's count and newest instant are
  // compared with it. A fall is a regression - the file was replaced by one that does not hold what it held - and it is
  // stated, with the rows themselves kept by the merge.
  const previous = snapshots.length > 1 ? snapshots[snapshots.length - 2].doc : null;
  const continuity = SLICES.map(slice => {
    const count = Array.isArray(merged[slice]) ? merged[slice].length : 0;
    // What the *live* file holds, not what the merge holds: the merge always keeps every row it has ever seen, so a fall
    // in it would say nothing. The finding is that the state file itself came back shorter than it was.
    const liveRows = Array.isArray(liveSlices[slice]) ? liveSlices[slice] : [];
    const liveCount = liveRows.length;
    const before = previous && previous.rows && Number.isFinite(Number(previous.rows[slice])) ? Number(previous.rows[slice]) : null;
    const newest = newestOf(slice, merged[slice] || []);
    const liveNewest = newestOf(slice, liveRows);
    const priorNewest = previous && previous.newest ? previous.newest[slice] || null : null;
    return {
      slice,
      rows: count,
      live_rows: liveCount,
      rows_read: rowsRead[slice] || 0,
      // How many rows were read more than once, across the snapshots and the live file: the same event seen again, which is
      // the whole point of an append-only archive. A collapse that is not a repeat is a loss, so the count is stated.
      repeats: Math.max(0, (rowsRead[slice] || 0) - count),
      previous_rows: before,
      regression: before !== null && liveCount < before,
      newest_utc: newest,
      live_newest_utc: liveNewest,
      previous_newest_utc: priorNewest,
      // The same rule read the other way: a newest instant that went *backwards* is the same loss as a count that fell.
      newest_went_back: Boolean(priorNewest && liveNewest && Date.parse(liveNewest) < Date.parse(priorNewest)),
      rows_only_in_archive: onlyInArchive[slice] || 0,
      // How many of the merged rows the capture log holds: the five-minute capture's own contribution, which is what keeps an
      // event the buffer rolled away at 09:00 in the evening's review.
      rows_from_capture: rowsFromCapture[slice] || 0
    };
  });

  const retained = {
    ...live,
    ...merged,
    retained: {
      schema_version: "trade-review-state-retained-v1",
      lane,
      built_at_utc: now.toISOString(),
      source_path: statePath,
      source_sha256: snapshot.source_sha256,
      archive: archiveDir,
      snapshots: snapshots.length,
      snapshot_written: path.basename(snapshotPath),
      rows: snapshot.rows,
      // The distinct events the merged file holds, and the repeats the trader's ring buffers wrote of them: a reader can see
      // that 200 rows of `closes` are two closes rather than a file that lost 198 of them.
      events: Object.fromEntries(continuity.map(entry => [entry.slice, entry.rows])),
      repeats: Object.fromEntries(continuity.map(entry => [entry.slice, entry.repeats])),
      continuity,
      // A snapshot whose count fell is a state file that lost rows between two runs: the merge still holds them, and the
      // review can say so rather than reading the shorter file as the whole record.
      regressions: continuity.filter(entry => entry.regression || entry.newest_went_back).map(entry => entry.slice),
      // The capture beside this: its cadence, what it last said, and the journal chain it holds. Named here so the review can
      // state that an event was watched for all day rather than read once at 21:00, and so a capture failure is visible beside
      // the rows rather than only in the host's task history.
      capture: captureStatus
        ? { ...captureStatus, events_read: captureEvents.events, log: captureEvents.file }
        : { events_read: captureEvents.events, log: captureEvents.file, status: null },
      note: "an append-only copy of this lane's reporting rows: every placement, stop amendment, cancellation, close and retired cycle the state file has held, merged newest-wins. A state file's age proves nothing about what it holds; this does"
    }
  };
  const mergedPath = path.join(archiveDir, "retained.json");
  fs.writeFileSync(mergedPath, `${JSON.stringify(retained, null, 2)}\n`, "utf8");
  return { snapshotPath, mergedPath, retained };
}

function main(argv = process.argv.slice(2)) {
  const options = { lane: null, state: null, archive: null };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    const next = () => argv[++index];
    if (token === "--lane") options.lane = String(next() || "");
    else if (token === "--state") options.state = path.resolve(String(next() || ""));
    else if (token === "--archive") options.archive = path.resolve(String(next() || ""));
    else if (token === "--help" || token === "-h") {
      console.log("usage: node scripts/retain-trade-review-state.js --lane <id> --state <state.json> --archive <dir>");
      return 0;
    } else if (token) {
      console.error(`unknown argument ${token}`);
      return 2;
    }
  }
  if (!options.lane || !options.state || !options.archive) {
    console.error("--lane, --state and --archive are all required");
    return 2;
  }
  if (!fs.existsSync(options.state)) {
    console.log(`retention: ${options.lane} has no state file at ${options.state}, so nothing is retained and its pages state the gap`);
    return 0;
  }
  const { snapshotPath, mergedPath, retained } = mergeLane({ lane: options.lane, statePath: options.state, archiveDir: path.join(options.archive, options.lane) });
  const rows = retained.retained.rows;
  const events = retained.retained.events;
  const counts = SLICES.filter(slice => Number.isFinite(Number(rows[slice]))).map(slice => `${slice} ${rows[slice]} rows / ${events[slice]} events`).join(", ");
  console.log(`retention: ${options.lane} ${counts || "no reporting rows"} · snapshot ${path.basename(snapshotPath)} · merged ${path.basename(mergedPath)} · ${retained.retained.snapshots} snapshot${retained.retained.snapshots === 1 ? "" : "s"}`);
  if (retained.retained.regressions.length) {
    console.log(`retention: WARN ${options.lane} lost rows between snapshots (${retained.retained.regressions.join(", ")}); the merged file still holds them`);
  }
  return 0;
}

if (require.main === module) process.exitCode = main();

module.exports = { identityOf, main, mergeLane, newestOf, slicesOf, SLICES, STAMPS };
