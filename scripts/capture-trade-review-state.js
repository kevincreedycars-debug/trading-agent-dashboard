// Capture each lane's reporting rows and its order journal often enough that a 200-row ring buffer cannot roll an event
// past the archive, and keep both in a private folder outside any temporary tree.
//
// Why this exists beside the evening run: each lane's trader writes one cumulative state file and replaces it whole on
// every tick, and the arrays the review reads (`placements`, `moves`, `cancellations`, `closes`, `retired`) are 200-row
// ring buffers. `scripts/retain-trade-review-state.js` snapshots those rows when the evening review is built, and one
// snapshot an evening cannot preserve an event the buffer rolled away at 09:00. Measured on the host on 2026-12-10, the
// busiest slice was FTMO 3's `placements`: 200 distinct placements spanning 362 hours, about 13 events a day, and FTMO 1's
// `moves` 200 distinct over 830 hours, about 6 a day. The producers tick every five minutes (LiveTradingLane-*,
// LiveTradingTraderTick-*: PT5M), so this capture runs at the same five minutes and sees at most one or two new rows a
// read. For an event to be rolled away unseen, 200 others would have to arrive in the same five minutes - some forty times
// the busiest day's whole rate - and the journal cross-check below would name it if they did.
//
// The durable copy does not rest on that margin. Every lane's trader already appends every order it sends to
// `tmp\live-trading-orders.log`: one JSON line per action (`open`, `modify`, `cancel`, `close`, `status`), a file that is
// never rewritten. Measured on the host on 2026-12-10, ftmo-1's holds 8.0 MB from 2026-11-03 with 249 `open`, 242
// `modify`, 521 `cancel`, 486 `close` and 10,637 `status` lines. This script copies the journal's new bytes into the
// archive by byte offset and records every chunk's range and sha256, so every journalled event survives whatever the
// state file's buffer does, and the chain is what proves the copy has no hole and no repeat.
//
// What it writes under <archive> (the host's private C:\live-trading\trade-review-archive; see --archive):
//   status.json                          every lane's capture, its findings, the cadence, and what the evidence covers
//   <lane>\capture\events.jsonl          one line per reporting row, the first time it is seen; identity-keyed, append-only
//   <lane>\capture\captures.jsonl        one line per capture: counts, newest instants, sha256 of the state file read
//   <lane>\capture\status.json           the lane's latest status and findings
//   <lane>\capture\journal\chunks\*      the journal's bytes, copied once each, in order
//   <lane>\capture\journal\offset.json   the chain: offset, size, every chunk's range and sha256, action counts
//   relay\documents\*                    the relay's own document when its bytes change, copied whole
//   relay\documents.jsonl                one line per archived document: instant, sha256, publisher commit, counts
//   relay\originals.jsonl                one line per copy: the original-risk inputs the documents state, and those absent
//   relay\status.json                    the relay's latest capture
//
// What it states rather than assumes away:
//   buffer_rollover       a slice's new rows in one interval reached its buffer's own capacity, so the ring may have
//                         turned over between two reads;
//   buffer_lost_overlap   the journal recorded an action between two captures and the state file showed no row for it -
//                         the buffer rolled past an event the archive never saw, named with both counts;
//   timestamp_regression  a slice's newest instant went backwards, the same loss as a count that fell;
//   producer_reset        several slices went backwards at once, or every row the file held is gone;
//   state_reverted        the state file's bytes are an earlier reading's, to the byte;
//   stale_input           the producer has not written for longer than the threshold (four producer ticks by default);
//   capture_gap           this capture did not run for longer than three cadences, so the archive has a hole there;
//   state_absent, state_unreadable, state_malformed, journal_absent, journal_unreadable, journal_reset, relay_unreadable.
//
// It never calls the history complete because nothing regressed. `completeness` states, per source, the instant the
// archive's evidence begins and what it cannot cover: rows before the first capture are only those the buffer still held
// then, and the journal chain covers its own bytes and no earlier ones.
//
// It reads and writes files and hashes bytes: no broker, no order function, no network, and no decision about a trade.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

// The row identity, the slice list and the newest-instant rule are the retention script's, so that a row the evening merge
// folds once is a row this archive holds once: two definitions of "the same event" would file the same amendment twice.
const retention = require("./retain-trade-review-state.js");

const SLICES = ["placements", "moves", "cancellations", "closes", "retired"];
// The journal's action names, and the slice each one's event is written to in the state file. `status` is the tick's own
// account read and carries no reporting row; it is counted so the chain can show the journal is still being appended to.
const JOURNAL_ACTIONS = ["open", "modify", "cancel", "close", "status"];
const ACTION_SLICE = { open: "placements", modify: "moves", cancel: "cancellations", close: "closes" };
const DEFAULT_CADENCE_SECONDS = 300;
const DEFAULT_STALE_SECONDS = 1200;
const DEFAULT_MAX_CHUNK_BYTES = 64 * 1024 * 1024;
// A journal's head is compared with what the chain first saw, so a replaced file is noticed even when its length grows: the
// first 64 KB is the cheapest window that is certain to be inside the part a rotation would rewrite.
const JOURNAL_HEAD_BYTES = 64 * 1024;
// A buffer only rolls over once it is full, and a handful of rows is not a ring buffer at all: the rollover finding needs a
// slice that had filled to a real capacity at the previous read, so a three-row `moves` list replaced by another three rows
// is not dressed up as a ring turning over between reads.
const ROLLOVER_MIN_CAPACITY = 50;

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function readJsonIfExists(file) {
  if (!file || !fs.existsSync(file)) return null;
  try {
    return readJson(file);
  } catch {
    return null;
  }
}

function writeJson(file, doc) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const body = `${JSON.stringify(doc, null, 2)}\n`;
  // Written whole and renamed into place, so a reader (the evening merge) never sees half a status file and a crash leaves
  // the previous one rather than a truncated one.
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, body, "utf8");
  fs.renameSync(temporary, file);
}

function appendJsonLines(file, docs) {
  if (!docs.length) return 0;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${docs.map(doc => JSON.stringify(doc)).join("\n")}\n`, "utf8");
  return docs.length;
}

// A JSON-lines file as documents, and how many lines could not be read. A torn last line is the one a crash leaves; it is
// counted rather than dropped, because a silently dropped line is a silently lost event.
function readJsonLines(file) {
  const out = { docs: [], unparsed: 0 };
  if (!file || !fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      out.docs.push(JSON.parse(line));
    } catch {
      out.unparsed += 1;
    }
  }
  return out;
}

function isoOrNull(value) {
  const stamp = Date.parse(value || "");
  return Number.isFinite(stamp) ? new Date(stamp).toISOString() : null;
}

function oldestOf(slice, rows) {
  const field = retention.STAMPS[slice];
  const stamps = (Array.isArray(rows) ? rows : [])
    .map(row => Date.parse((row && row[field]) || ""))
    .filter(Number.isFinite);
  return stamps.length ? new Date(Math.min(...stamps)).toISOString() : null;
}

function hoursBetween(from, to) {
  if (!from || !to) return null;
  return Number(((Date.parse(to) - Date.parse(from)) / 3600000).toFixed(1));
}

// The journal's bytes read as one JSON document a line. `action` is the only field this interprets, and a line without one
// is counted rather than guessed at: this is an archive, not a parser of the trader's semantics.
function countJournalActions(text) {
  const counts = Object.fromEntries(JOURNAL_ACTIONS.map(name => [name, 0]));
  let lines = 0;
  let unparsed = 0;
  let firstUtc = null;
  let lastUtc = null;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    lines += 1;
    let doc = null;
    try {
      doc = JSON.parse(line);
    } catch {
      unparsed += 1;
      continue;
    }
    const action = doc && typeof doc.action === "string" ? doc.action : "";
    if (action) counts[action] = (counts[action] || 0) + 1;
    const at = isoOrNull(doc && doc.at_utc);
    if (at) {
      if (!firstUtc || at < firstUtc) firstUtc = at;
      if (!lastUtc || at > lastUtc) lastUtc = at;
    }
  }
  return { counts, lines, unparsed, first_utc: firstUtc, last_utc: lastUtc };
}

function eventIndexPath(captureDir) {
  return path.join(captureDir, "index.json");
}

// The identities already in the log, with the log's byte length they were counted at. A log that does not match the index -
// a crash between the append and the index write, or an index deleted - is re-read rather than trusted: one pass over the
// archive is cheaper than re-appending events it holds or skipping events it does not.
function loadEventIndex(captureDir, eventsFile) {
  const size = fs.existsSync(eventsFile) ? fs.statSync(eventsFile).size : 0;
  const index = readJsonIfExists(eventIndexPath(captureDir));
  if (index && index.bytes === size && Array.isArray(index.slices)) {
    const slices = {};
    for (const entry of index.slices) if (entry && entry.slice) slices[entry.slice] = new Set(entry.identities || []);
    return { slices, events: Number(index.events) || 0, bytes: size, rebuilt: false };
  }
  const { docs, unparsed } = readJsonLines(eventsFile);
  const slices = {};
  for (const doc of docs) {
    if (!doc || !doc.slice || !doc.identity) continue;
    if (!slices[doc.slice]) slices[doc.slice] = new Set();
    slices[doc.slice].add(doc.identity);
  }
  return { slices, events: docs.length, bytes: size, rebuilt: true, unparsed };
}

function saveEventIndex(captureDir, index) {
  writeJson(eventIndexPath(captureDir), {
    schema_version: "trade-review-event-index-v1",
    events: index.events,
    bytes: index.bytes,
    slices: Object.entries(index.slices).map(([slice, set]) => ({ slice, identities: [...set] }))
  });
}



// One lane's state file read once: every row it holds that the log has never seen is appended to the log with the instant
// it was first seen, and every slice is compared with the previous capture. Nothing is written until the state file has been
// read whole and parsed - a half-read file must not look like a file that lost rows.
function captureLane(options) {
  const lane = String(options.lane);
  const statePath = path.resolve(String(options.statePath));
  const journalPath = options.journalPath ? path.resolve(String(options.journalPath)) : null;
  const archiveDir = path.resolve(String(options.archiveDir));
  const now = options.now ? new Date(options.now) : new Date();
  const cadenceSeconds = Number(options.cadenceSeconds || DEFAULT_CADENCE_SECONDS);
  const staleSeconds = Number(options.staleSeconds || DEFAULT_STALE_SECONDS);
  const maxChunkBytes = Number(options.maxChunkBytes || DEFAULT_MAX_CHUNK_BYTES);
  const nowUtc = now.toISOString();
  const captureDir = path.join(archiveDir, lane, "capture");
  fs.mkdirSync(captureDir, { recursive: true });
  const eventsFile = path.join(captureDir, "events.jsonl");
  const capturesFile = path.join(captureDir, "captures.jsonl");
  const statusFile = path.join(captureDir, "status.json");
  const previous = readJsonIfExists(statusFile);
  const history = readJsonLines(capturesFile);
  const findings = [];
  const add = (kind, severity, message, detail = {}) => findings.push({ kind, severity, message, ...detail });

  let stat = null;
  let bytes = null;
  let doc = null;
  let absent = false;
  let failed = false;
  let error = null;
  try {
    stat = fs.statSync(statePath);
    bytes = fs.readFileSync(statePath);
    doc = JSON.parse(bytes.toString("utf8"));
  } catch (caught) {
    if (caught && caught.code === "ENOENT") {
      absent = true;
      error = "absent";
    } else {
      failed = true;
      error = (caught && caught.message) || String(caught);
    }
  }

  if (absent) {
    add("state_absent", "warning", `${lane} has no state file at ${statePath}, so nothing was captured for it this run`, { path: statePath });
  } else if (failed) {
    const kind = bytes === null ? "state_unreadable" : "state_malformed";
    add(kind, "error", `${lane}'s state file at ${statePath} could not be read as one: ${error}`, { path: statePath, error });
  }

  const slices = {};
  const regressed = [];
  let priorRowsTotal = 0;
  let rowsTotal = 0;
  let eventsAdded = 0;
  let eventsArchived = 0;
  let indexRebuilt = false;
  let index = null;
  let digest = null;

  if (doc) {
    digest = sha256(bytes);
    index = loadEventIndex(captureDir, eventsFile);
    indexRebuilt = index.rebuilt === true;
    const currentSlices = retention.slicesOf(doc);
    const newDocs = [];
    for (const slice of SLICES) {
      const rows = Array.isArray(currentSlices[slice]) ? currentSlices[slice] : null;
      if (!rows) continue;
      const rowByIdentity = new Map();
      for (const row of rows) rowByIdentity.set(retention.identityOf(slice, row), row);
      const seen = new Set(rowByIdentity.keys());
      const known = index.slices[slice] || new Set();
      const fresh = [...seen].filter(identity => !known.has(identity));
      for (const identity of fresh) {
        newDocs.push({
          schema_version: "trade-review-state-event-v1",
          first_seen_utc: nowUtc,
          lane,
          slice,
          identity,
          source_sha256: digest,
          row: rowByIdentity.get(identity)
        });
        known.add(identity);
      }
      index.slices[slice] = known;

      const prior = previous && previous.state && previous.state.slices ? previous.state.slices[slice] : null;
      const priorIds = new Set(prior && Array.isArray(prior.identities) ? prior.identities : []);
      const dropped = [...priorIds].filter(identity => !seen.has(identity));
      // A row that left the buffer and is in no line of the log was never captured: that, not a row's absence, is the loss.
      const droppedUnarchived = dropped.filter(identity => !known.has(identity));
      const capacity = Math.max(Number((prior && prior.capacity_rows) || 0), rows.length);
      const newest = retention.newestOf(slice, rows);
      const oldest = oldestOf(slice, rows);
      const priorNewest = prior ? prior.newest_utc : null;
      const wentBack = Boolean(priorNewest && newest && Date.parse(newest) < Date.parse(priorNewest) - 1000);

      priorRowsTotal += prior && Number.isFinite(Number(prior.rows)) ? Number(prior.rows) : 0;
      rowsTotal += rows.length;

      if (capacity >= ROLLOVER_MIN_CAPACITY && prior && Number(prior.rows) >= capacity && fresh.length >= capacity) {
        add("buffer_rollover", "warning",
          `${lane} ${slice}: ${fresh.length} new distinct rows in one ${cadenceSeconds}s interval against a ${capacity}-row buffer, so the ring may have turned over between two reads and events outside this archive's view may be missing`,
          { slice, new_rows: fresh.length, capacity_rows: capacity, cadence_seconds: cadenceSeconds });
      }
      if (droppedUnarchived.length) {
        add("archive_miss", "error",
          `${lane} ${slice}: ${droppedUnarchived.length} row(s) left the buffer that this archive never logged, so they are lost`,
          { slice, identities: droppedUnarchived.slice(0, 20) });
      }
      if (wentBack) {
        regressed.push(slice);
        add("timestamp_regression", "warning",
          `${lane} ${slice}: the newest instant went backwards from ${priorNewest} to ${newest}, which is the same loss as a count that fell`,
          { slice, previous_newest_utc: priorNewest, newest_utc: newest });
      }
      slices[slice] = {
        rows: rows.length,
        distinct: seen.size,
        events_archived: known.size,
        new_events: fresh.length,
        dropped_since_last: dropped.length,
        capacity_rows: capacity,
        oldest_utc: oldest,
        newest_utc: newest,
        span_hours: hoursBetween(oldest, newest),
        previous_rows: prior && Number.isFinite(Number(prior.rows)) ? Number(prior.rows) : null,
        previous_newest_utc: priorNewest,
        // The identities as they are now, so the next capture can say which rows left the buffer rather than only how many:
        // a count alone cannot tell a ring buffer advancing from a file that lost a row it should still hold.
        identities: [...seen]
      };
    }
    if (newDocs.length) {
      appendJsonLines(eventsFile, newDocs);
      eventsAdded = newDocs.length;
      index.events += newDocs.length;
      index.bytes = fs.statSync(eventsFile).size;
    }
    saveEventIndex(captureDir, index);
    eventsArchived = index.events;

    if (regressed.length >= 2 || (priorRowsTotal >= 20 && rowsTotal === 0)) {
      add("producer_reset", "error",
        `${lane}: ${rowsTotal === 0 ? "every reporting row the file held is gone" : `${regressed.length} slices went backwards at once (${regressed.join(", ")})`} - the trader restarted with a state file that does not continue the one before it`,
        { slices: regressed, previous_rows: priorRowsTotal, rows: rowsTotal });
    }
    // The same bytes as an earlier reading *and* an instant that went backwards is a file that has been put back; an idle
    // producer repeats its bytes with the same instants, never with older ones.
    const priorRecord = history.docs.length ? history.docs[history.docs.length - 1] : null;
    const earlier = history.docs
      .filter(record => record && record.state_sha256 === digest && (!priorRecord || record.taken_at_utc !== priorRecord.taken_at_utc))
      .pop();
    if (earlier && regressed.length) {
      add("state_reverted", "error",
        `${lane}'s state file is byte for byte the reading taken at ${earlier.taken_at_utc} (sha256 ${digest.slice(0, 12)}...), so an older one was put back`,
        { sha256: digest, earlier_taken_at_utc: earlier.taken_at_utc, slices: regressed });
    }
  }

  // The journal is copied whether or not the state file could be read: it is the record that does not depend on the state
  // file at all, and a night the state file is unreadable is the night it matters most.
  let journal = null;
  if (journalPath) {
    journal = captureJournal({ lane, journalPath, captureDir, now, maxChunkBytes });
    for (const finding of journal.findings) findings.push(finding);
    const priorJournal = previous && previous.journal ? previous.journal : null;
    if (priorJournal && priorJournal.actions && journal.summary.actions) {
      for (const [action, slice] of Object.entries(ACTION_SLICE)) {
        const delta = Number(journal.summary.actions[action] || 0) - Number(priorJournal.actions[action] || 0);
        const freshRows = slices[slice] ? slices[slice].new_events : null;
        if (delta <= 0) continue;
        if (freshRows === 0) {
          add("buffer_lost_overlap", "warning",
            `${lane}: the journal recorded ${delta} ${action} line(s) since the last capture and the state file showed no new ${slice} row, so the buffer rolled past an event this archive never saw`,
            { action, slice, journal_delta: delta, new_state_rows: freshRows });
        } else if (freshRows !== null && freshRows < delta) {
          add("journal_state_difference", "info",
            `${lane}: ${delta} ${action} line(s) in the journal against ${freshRows} new ${slice} row(s) since the last capture; the journal also records attempts that write no row, so this is stated and not called a loss`,
            { action, slice, journal_delta: delta, new_state_rows: freshRows });
        }
      }
    }
  }

  // Staleness is the producer's liveness, and the state file's age alone does not measure it: the host's traders append to
  // their journals on every tick and rewrite the state file only when their state changes, so a quiet market leaves the state
  // file hours old while the trader is alive. The journal's last line is the tick's own evidence; the state file's age is
  // reported beside it and called idle rather than stale.
  const stateAgeSeconds = stat ? Math.round((now.getTime() - stat.mtimeMs) / 1000) : null;
  const journalLastUtc = journal && journal.summary ? journal.summary.last_line_utc : null;
  const journalAgeSeconds = journalLastUtc && Number.isFinite(Date.parse(journalLastUtc))
    ? Math.round((now.getTime() - Date.parse(journalLastUtc)) / 1000)
    : null;
  if (journalAgeSeconds !== null) {
    if (journalAgeSeconds > staleSeconds) {
      add("stale_input", journalAgeSeconds > staleSeconds * 3 ? "error" : "warning",
        `${lane}'s trader has not appended to ${journalPath} for ${journalAgeSeconds}s (threshold ${staleSeconds}s, its own tick 300s), so it is not running`,
        { path: journalPath, age_seconds: journalAgeSeconds, threshold_seconds: staleSeconds, last_line_utc: journalLastUtc });
    } else if (stateAgeSeconds !== null && stateAgeSeconds > staleSeconds) {
      add("state_idle", "info",
        `${lane}'s state file has not changed for ${stateAgeSeconds}s while its journal is current to ${journalLastUtc}: the trader rewrites the state file when its state changes, so this is stated and not called stale`,
        { path: statePath, age_seconds: stateAgeSeconds, journal_last_line_utc: journalLastUtc });
    }
  } else if (stateAgeSeconds !== null && stateAgeSeconds > staleSeconds) {
    // No journal to tell the two apart: then the file's own age is the only liveness there is, and it is reported as such.
    add("stale_input", stateAgeSeconds > staleSeconds * 3 ? "error" : "warning",
      `${lane}'s trader last wrote ${statePath} ${stateAgeSeconds}s ago (threshold ${staleSeconds}s) and there is no journal to show it ticking`,
      { path: statePath, age_seconds: stateAgeSeconds, threshold_seconds: staleSeconds });
  }

  const previousTaken = previous && previous.taken_at_utc ? previous.taken_at_utc : null;
  let gapSeconds = null;
  if (previousTaken && Number.isFinite(Date.parse(previousTaken))) {
    gapSeconds = Math.round((now.getTime() - Date.parse(previousTaken)) / 1000);
    if (gapSeconds > cadenceSeconds * 3) {
      add("capture_gap", "warning",
        `this capture ran ${gapSeconds}s after the previous one (cadence ${cadenceSeconds}s, three cadences ${cadenceSeconds * 3}s), so the archive has a hole there`,
        { gap_seconds: gapSeconds, cadence_seconds: cadenceSeconds, previous_taken_at_utc: previousTaken });
    }
  }

  const ageSeconds = stat ? Math.round((now.getTime() - stat.mtimeMs) / 1000) : null;
  const status = {
    schema_version: "trade-review-capture-status-v1",
    lane,
    taken_at_utc: nowUtc,
    cadence_seconds: cadenceSeconds,
    stale_seconds: staleSeconds,
    ok: !failed && !absent,
    failed,
    absent,
    error,
    state: doc
      ? {
        path: statePath,
        bytes: bytes.length,
        sha256: digest,
        mtime_utc: stat ? new Date(stat.mtimeMs).toISOString() : null,
        age_seconds: ageSeconds,
        slices,
        new_events: eventsAdded,
        events_archived: eventsArchived,
        index_rebuilt: indexRebuilt
      }
      : { path: statePath, absent, error, slices: {}, new_events: 0, events_archived: 0 },
    journal: journal ? journal.summary : null,
    findings,
    previous: previousTaken ? { taken_at_utc: previousTaken, seconds_before: gapSeconds } : null,
    captures: history.docs.length + 1,
    note: "one lane's reporting rows and order journal, captured on the capture cadence rather than once an evening: the state file's ring buffers roll, so each event is kept at the instant it is seen and the journal's bytes by the offsets the chain records. This states what was seen; it does not claim what was never seen."
  };
  writeJson(statusFile, status);
  appendJsonLines(capturesFile, [{
    schema_version: "trade-review-capture-record-v1",
    taken_at_utc: nowUtc,
    state_sha256: digest,
    state_bytes: bytes ? bytes.length : null,
    new_events: eventsAdded,
    events_archived: eventsArchived,
    slices: Object.fromEntries(Object.entries(slices).map(([slice, entry]) => [slice, {
      rows: entry.rows, distinct: entry.distinct, new_events: entry.new_events, newest_utc: entry.newest_utc
    }])),
    journal: journal ? { offset: journal.summary.offset, bytes_copied: journal.summary.bytes_copied, actions: journal.summary.actions } : null,
    findings: findings.map(finding => finding.kind)
  }]);
  return {
    lane,
    ok: status.ok,
    failed,
    absent,
    findings,
    status,
    statusFile,
    captureDir,
    slices,
    journal,
    // The instant this lane's evidence begins: the first capture the archive holds for it, which is what the completeness
    // block states instead of letting a quiet run imply a complete history.
    firstCaptureUtc: history.docs.length ? history.docs[0].taken_at_utc : nowUtc
  };
}


// A byte range of a file, read through a handle so the read is of the bytes at that offset rather than of a decoded string.
function readRange(file, start, length) {
  const handle = fs.openSync(file, "r");
  try {
    const buffer = Buffer.alloc(length);
    let read = 0;
    while (read < length) {
      const got = fs.readSync(handle, buffer, read, length - read, start + read);
      if (!got) break;
      read += got;
    }
    return buffer.subarray(0, read);
  } finally {
    fs.closeSync(handle);
  }
}

// The journal as a chain of byte ranges, each copied once. The copy stops at the last complete line in its window because the
// trader is appending while this reads: a half-written line waits for the next capture instead of being archived as an
// event. A file whose head bytes changed, or that is shorter than what the chain has copied, is not the file the chain was
// built from - the chain starts again at byte 0, earlier chunks stay, and the reset is recorded with what was known. The two
// chains are never called one history.
function captureJournal(options) {
  const lane = String(options.lane);
  const journalPath = path.resolve(String(options.journalPath));
  const captureDir = path.resolve(String(options.captureDir));
  const now = options.now ? new Date(options.now) : new Date();
  const maxChunkBytes = Number(options.maxChunkBytes || DEFAULT_MAX_CHUNK_BYTES);
  const settleMs = Number(options.settleMs || 120000);
  const nowUtc = now.toISOString();
  const dir = path.join(captureDir, "journal");
  const chunksDir = path.join(dir, "chunks");
  fs.mkdirSync(chunksDir, { recursive: true });
  const checkpointFile = path.join(dir, "offset.json");
  const findings = [];
  const add = (kind, severity, message, detail = {}) => findings.push({ kind, severity, message, ...detail });
  const checkpoint = readJsonIfExists(checkpointFile) || {
    schema_version: "trade-review-journal-chain-v1",
    lane,
    path: journalPath
  };
  checkpoint.chunks = Array.isArray(checkpoint.chunks) ? checkpoint.chunks : [];
  checkpoint.resets = Array.isArray(checkpoint.resets) ? checkpoint.resets : [];
  checkpoint.actions = checkpoint.actions && typeof checkpoint.actions === "object" ? checkpoint.actions : {};
  checkpoint.offset = Number(checkpoint.offset) || 0;
  checkpoint.lines = Number(checkpoint.lines) || 0;
  checkpoint.unparsed = Number(checkpoint.unparsed) || 0;

  let stat = null;
  try {
    stat = fs.statSync(journalPath);
  } catch (caught) {
    if (caught && caught.code === "ENOENT") {
      add("journal_absent", "warning", `${lane} has no order journal at ${journalPath}, so nothing of its executions is archived`, { path: journalPath });
      return { findings, summary: { path: journalPath, absent: true, offset: checkpoint.offset, size: 0, head_sha256: checkpoint.head_sha256 || null, bytes_copied: 0, chunks: checkpoint.chunks.length, actions: checkpoint.actions, resets: checkpoint.resets.length } };
    }
    add("journal_unreadable", "error", `${lane}'s order journal at ${journalPath} could not be read: ${(caught && caught.message) || caught}`, { path: journalPath });
    return { findings, summary: { path: journalPath, readable: false, offset: checkpoint.offset, size: 0, bytes_copied: 0, chunks: checkpoint.chunks.length, actions: checkpoint.actions, resets: checkpoint.resets.length } };
  }



  const size = stat.size;
  // The head window's length is fixed at the chain's first sight of the file. Comparing the first 64 KB of a 2 KB file would
  // make every append look like a replaced file, which is the opposite of the truth; the window is what was seen, and the
  // anchor below is what notices a rewrite further in.
  if (!checkpoint.head_bytes) checkpoint.head_bytes = Math.min(size, JOURNAL_HEAD_BYTES);
  const headLen = Math.min(checkpoint.head_bytes, size);
  let headSha = sha256(readRange(journalPath, 0, headLen));
  const anchor = checkpoint.anchor && Number(checkpoint.anchor.bytes) > 0 ? checkpoint.anchor : null;
  const anchorMoved = Boolean(anchor
    && sha256(readRange(journalPath, Number(anchor.from) || 0, Number(anchor.bytes) || 0)) !== anchor.sha256);
  const replaced = Boolean(checkpoint.head_sha256 && (checkpoint.head_sha256 !== headSha || anchorMoved));
  const truncated = !replaced && size < checkpoint.offset;
  if (replaced || truncated) {
    checkpoint.resets.push({
      detected_at_utc: nowUtc,
      reason: truncated
        ? `the file is ${size} B, shorter than the ${checkpoint.offset} B copied`
        : (anchorMoved ? "the bytes already copied have changed" : "the head bytes changed"),
      previous: { offset: checkpoint.offset, size: checkpoint.size, head_sha256: checkpoint.head_sha256 },
      actions: checkpoint.actions,
      chunks: checkpoint.chunks.length
    });
    add("journal_reset", "error",
      `${lane}'s order journal at ${journalPath} was ${replaced ? "replaced" : "truncated"}: ${size} B now against ${checkpoint.offset} B copied, so the chain starts again at byte 0 and the earlier chunks are kept and named`,
      { path: journalPath, size, previous_offset: checkpoint.offset, previous_head_sha256: checkpoint.head_sha256, head_sha256: headSha });
    checkpoint.chunks = [];
    checkpoint.offset = 0;
    checkpoint.actions = {};
    checkpoint.lines = 0;
    checkpoint.unparsed = 0;
    checkpoint.first_utc = null;
    checkpoint.last_utc = null;
    // The new chain takes its own head window and anchor: the old ones describe a file that is no longer there.
    checkpoint.head_bytes = Math.min(size, JOURNAL_HEAD_BYTES);
    checkpoint.anchor = null;
    headSha = sha256(readRange(journalPath, 0, checkpoint.head_bytes));
  }
  checkpoint.head_sha256 = headSha;


  let copied = 0;
  let offset = checkpoint.offset;
  const archive = bytes => {
    const to = offset + bytes.length;
    const name = `${nowUtc.replace(/[:.]/g, "-")}-${offset}-${to}.log`;
    fs.writeFileSync(path.join(chunksDir, name), bytes);
    checkpoint.chunks.push({ file: name, from: offset, to, bytes: bytes.length, sha256: sha256(bytes) });
    const counted = countJournalActions(bytes.toString("utf8"));
    for (const [action, value] of Object.entries(counted.counts)) checkpoint.actions[action] = Number(checkpoint.actions[action] || 0) + value;
    checkpoint.lines += counted.lines;
    checkpoint.unparsed += counted.unparsed;
    if (counted.first_utc && (!checkpoint.first_utc || counted.first_utc < checkpoint.first_utc)) checkpoint.first_utc = counted.first_utc;
    if (counted.last_utc && (!checkpoint.last_utc || counted.last_utc > checkpoint.last_utc)) checkpoint.last_utc = counted.last_utc;
    offset = to;
    copied += bytes.length;
  };
  while (offset < size) {
    const window = readRange(journalPath, offset, Math.min(size - offset, maxChunkBytes));
    if (!window.length) break;
    const lastNewline = window.lastIndexOf(0x0a);
    if (lastNewline < 0) {
      // No complete line in this window. If the writer has gone quiet the tail is archived as it stands, so the last line a
      // trader ever wrote is not left outside the archive for want of a newline.
      if (now.getTime() - stat.mtimeMs > settleMs) archive(window);
      break;
    }
    archive(window.subarray(0, lastNewline + 1));
    if (lastNewline + 1 < window.length) break;
  }
  checkpoint.offset = offset;
  checkpoint.size = size;
  // The last four kilobytes already copied, hashed: the next capture checks them against the file, so a rewrite that keeps
  // the head intact is still noticed rather than read as a file that only grew.
  if (offset > 0) {
    const from = Math.max(0, offset - 4096);
    checkpoint.anchor = { from, bytes: offset - from, sha256: sha256(readRange(journalPath, from, offset - from)) };
  }
  checkpoint.updated_at_utc = nowUtc;
  writeJson(checkpointFile, checkpoint);
  const summary = {
    path: journalPath,
    size,
    offset,
    head_sha256: headSha,
    bytes_copied: copied,
    chunks: checkpoint.chunks.length,
    actions: checkpoint.actions,
    lines: checkpoint.lines,
    unparsed: checkpoint.unparsed,
    first_line_utc: checkpoint.first_utc || null,
    last_line_utc: checkpoint.last_utc || null,
    resets: checkpoint.resets.length
  };
  return { findings, summary };
}

// A checkout's commit, read as files: a detached HEAD is the commit itself, a branch's HEAD is a ref path, and a packed ref
// is a line in packed-refs. A checkout that cannot be read states no commit rather than a wrong one, and no git binary is
// run - this script reads and writes files only.
function readGitHead(directory) {
  const gitDir = path.join(directory, ".git");
  const headFile = path.join(gitDir, "HEAD");
  if (!fs.existsSync(headFile)) return null;
  const head = fs.readFileSync(headFile, "utf8").trim();
  if (/^[0-9a-f]{40}$/i.test(head)) return head.toLowerCase();
  const match = /^ref:\s+(.+)$/.exec(head);
  if (!match) return null;
  const refFile = path.join(gitDir, ...match[1].split("/"));
  if (fs.existsSync(refFile)) return fs.readFileSync(refFile, "utf8").trim().toLowerCase();
  const packed = path.join(gitDir, "packed-refs");
  if (fs.existsSync(packed)) {
    for (const line of fs.readFileSync(packed, "utf8").split(/\r?\n/)) {
      const parts = line.trim().split(/\s+/);
      if (parts.length === 2 && parts[1] === match[1]) return parts[0].toLowerCase();
    }
  }
  return null;
}

// The relay's own evidence, archived as it stands. Its document is copied whole whenever its bytes change, so a copy's own
// account of itself is kept beside the lane's; and each copy's original-risk inputs are written to an append-only line the
// first time they are seen, naming the fields that are absent. Nothing is inferred: a stop the document does not state is
// recorded as absent, never reconstructed as an amendment, and a mapping that was already archived is not written twice.
function captureRelay(options) {
  const archiveDir = path.resolve(String(options.archiveDir));
  const copierPath = options.copierPath ? path.resolve(String(options.copierPath)) : null;
  const publisherDir = options.publisherDir ? path.resolve(String(options.publisherDir)) : null;
  const now = options.now ? new Date(options.now) : new Date();
  const nowUtc = now.toISOString();
  const dir = path.join(archiveDir, "relay");
  const documentsDir = path.join(dir, "documents");
  const documentsFile = path.join(dir, "documents.jsonl");
  const originalsFile = path.join(dir, "originals.jsonl");
  const statusFile = path.join(dir, "status.json");
  const findings = [];
  const add = (kind, severity, message, detail = {}) => findings.push({ kind, severity, message, ...detail });
  const publisherCommit = publisherDir ? readGitHead(publisherDir) : null;
  const status = {
    schema_version: "trade-review-relay-status-v1",
    taken_at_utc: nowUtc,
    publisher_commit: publisherCommit,
    document: null,
    new_document: false,
    originals: {
      rows: 0,
      new_rows: 0,
      rows_missing_stop_price: 0,
      rows_missing_source_ticket: 0,
      unmatched_closed: 0,
      new_rows_missing_stop_price: 0,
      new_rows_missing_source_ticket: 0,
      new_unmatched_closed: 0
    },
    findings,
    note: "the relay's executions and the original-risk inputs its own documents state: archived, never inferred. A copy whose stop is absent stays absent here, and no amendment history is written for it."
  };
  if (!copierPath) {
    add("relay_not_named", "info", "no relay document was named, so none was archived this run", {});
    writeJson(statusFile, status);
    return { status, findings };
  }
  let bytes = null;
  try {
    bytes = fs.readFileSync(copierPath);
  } catch (caught) {
    add("relay_unreadable", "error", `the relay document at ${copierPath} could not be read: ${(caught && caught.message) || caught}`, { path: copierPath });
    writeJson(statusFile, status);
    return { status, findings };
  }
  let doc = null;
  try {
    doc = JSON.parse(bytes.toString("utf8"));
  } catch (caught) {
    add("relay_malformed", "error", `the relay document at ${copierPath} is not JSON: ${(caught && caught.message) || caught}`, { path: copierPath });
  }
  const digest = sha256(bytes);
  const account = doc && doc.account && typeof doc.account === "object" ? doc.account : {};
  const record = {
    schema_version: "trade-review-relay-document-v1",
    observed_at_utc: nowUtc,
    path: copierPath,
    sha256: digest,
    bytes: bytes.length,
    publisher_commit: publisherCommit,
    generated_at_utc: doc ? isoOrNull(doc.generated_at_utc) : null,
    mappings: doc && Array.isArray(doc.mappings) ? doc.mappings.length : null,
    closed_trades: doc && Array.isArray(doc.closed_trades) ? doc.closed_trades.length : null,
    open_positions: Number.isFinite(Number(account.open_positions)) ? Number(account.open_positions) : null,
    balance: Number.isFinite(Number(account.balance)) ? Number(account.balance) : null,
    archived: null
  };
  const archivedDocuments = readJsonLines(documentsFile).docs;
  const lastDocument = archivedDocuments.length ? archivedDocuments[archivedDocuments.length - 1] : null;
  if (!lastDocument || lastDocument.sha256 !== digest) {
    fs.mkdirSync(documentsDir, { recursive: true });
    const name = `${nowUtc.replace(/[:.]/g, "-")}-${digest.slice(0, 12)}.json`;
    fs.writeFileSync(path.join(documentsDir, name), bytes);
    record.archived = name;
    appendJsonLines(documentsFile, [record]);
    status.new_document = true;
  }
  status.document = record;


  if (doc) {
    const mappings = Array.isArray(doc.mappings) ? doc.mappings : [];
    const closedTrades = Array.isArray(doc.closed_trades) ? doc.closed_trades : [];
    const closedByPosition = new Map();
    for (const row of closedTrades) {
      if (!row || row.position_id === undefined || row.position_id === null) continue;
      closedByPosition.set(String(row.position_id), row);
    }
    const mappedPositions = new Set();
    const archived = readJsonLines(originalsFile).docs.filter(row => row && row.identity);
    const existing = new Set(archived.map(row => row.identity));
    const fresh = [];
    const text = value => (value === undefined || value === null ? "" : String(value));
    const state = (row, positionId, source) => {
      const position = text(positionId);
      const ticket = text(row.source_ticket);
      const stop = row.stop_price === undefined || row.stop_price === null || row.stop_price === "" ? null : Number(row.stop_price);
      const entry = row.entry_price === undefined || row.entry_price === null || row.entry_price === "" ? null : Number(row.entry_price);
      const present = [];
      if (ticket) present.push("source_ticket");
      if (Number.isFinite(stop)) present.push("stop_price");
      if (Number.isFinite(entry)) present.push("entry_price");
      const missing = ["source_ticket", "stop_price"].filter(field => !present.includes(field));
      const closed = closedByPosition.get(position) || null;
      return {
        schema_version: "trade-review-relay-original-v1",
        first_seen_utc: nowUtc,
        identity: `${position}|${ticket}`,
        source,
        position_id: position || null,
        source_ticket: ticket || null,
        symbol: row.symbol || row.source_symbol || null,
        side: row.side || null,
        status: row.status || row.copy_kind || null,
        volume_lots: row.volume_lots === undefined ? null : row.volume_lots,
        entry_price: Number.isFinite(entry) ? entry : null,
        stop_price: Number.isFinite(stop) ? stop : null,
        target_price: row.target_price === undefined ? null : row.target_price,
        copied_utc: isoOrNull(row.copied_utc),
        closed_utc: isoOrNull(row.closed_utc) || (closed ? isoOrNull(closed.closed) : null),
        net_profit: closed && Number.isFinite(Number(closed.net_profit)) ? Number(closed.net_profit) : null,
        fields_present: present,
        fields_absent: missing,
        publisher_commit: publisherCommit
      };
    };
    for (const row of mappings) {
      if (!row || typeof row !== "object") continue;
      const positionId = row.target_position_id === undefined ? row.position_id : row.target_position_id;
      if (positionId !== undefined && positionId !== null) mappedPositions.add(String(positionId));
      const entry = state(row, positionId, "copier_mapping");
      if (!existing.has(entry.identity)) { existing.add(entry.identity); fresh.push(entry); }
    }
    // A closed trade with no mapping is the destination's own record of an execution whose mapping the store no longer
    // holds. Its money and its ticket are the document's; its stop is stated as absent rather than taken from a mapping that
    // is not there.
    for (const row of closedTrades) {
      if (!row || row.position_id === undefined || row.position_id === null) continue;
      if (mappedPositions.has(String(row.position_id))) continue;
      const entry = state(row, row.position_id, "closed_trade");
      entry.symbol = row.symbol || entry.symbol;
      entry.volume_lots = row.volume_lots === undefined ? entry.volume_lots : row.volume_lots;
      entry.copied_utc = isoOrNull(row.opened) || entry.copied_utc;
      if (!existing.has(entry.identity)) { existing.add(entry.identity); fresh.push(entry); }
    }
    // Counted over the whole archive, not only this read: "18 of 101 archived copies state no stop" is a property of the
    // record, while "this read added 3 and none of them states a stop" is a property of the read. Both are stated, separately.
    const all = archived.concat(fresh);
    const withoutStop = row => row.stop_price === null || row.stop_price === undefined;
    const withoutTicket = row => !row.source_ticket;
    status.originals = {
      rows: all.length,
      new_rows: fresh.length,
      rows_missing_stop_price: all.filter(withoutStop).length,
      rows_missing_source_ticket: all.filter(withoutTicket).length,
      unmatched_closed: all.filter(row => row.source === "closed_trade").length,
      new_rows_missing_stop_price: fresh.filter(withoutStop).length,
      new_rows_missing_source_ticket: fresh.filter(withoutTicket).length,
      new_unmatched_closed: fresh.filter(row => row.source === "closed_trade").length
    };
    if (fresh.length) appendJsonLines(originalsFile, fresh);
  }
  writeJson(statusFile, status);
  return { status, findings };
}


// Where a lane's files are: the layout the lanes file means first (<lane root>/<root>), then one ancestor at a time, bounded
// at three. On the host the lanes file says ../ftmo2 and ../ftmo3 while the files are at C:\ftmo2 and C:\ftmo3, and
// resolving only the intended layout is how the 9 December review stated two accounts' placements as unrecorded while the
// files that record them sat unread.
function resolveLaneDir(base, root) {
  const first = path.resolve(base, root);
  let at = path.resolve(base);
  for (let level = 0; level < 4; level += 1) {
    const candidate = path.resolve(at, root);
    if (fs.existsSync(candidate)) return { dir: candidate, level, first };
    const parent = path.dirname(at);
    if (parent === at) break;
    at = parent;
  }
  return { dir: null, level: null, first };
}

function main(argv = process.argv.slice(2)) {
  const options = {
    lanes: null,
    laneRoot: null,
    archive: null,
    copier: null,
    publisher: null,
    cadenceSeconds: DEFAULT_CADENCE_SECONDS,
    staleSeconds: DEFAULT_STALE_SECONDS,
    statePaths: {},
    journalPaths: {}
  };
  const assignLanePath = (target, value) => {
    const text = String(value || "");
    const at = text.indexOf("=");
    if (at > 0 && at < text.length - 1) target[text.slice(0, at)] = path.resolve(text.slice(at + 1));
    else if (text) target["*"] = path.resolve(text);
  };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    const next = () => argv[++index];
    if (token === "--lanes") options.lanes = path.resolve(String(next() || ""));
    else if (token === "--lane-root") options.laneRoot = path.resolve(String(next() || ""));
    else if (token === "--archive") options.archive = path.resolve(String(next() || ""));
    else if (token === "--copier") options.copier = path.resolve(String(next() || ""));
    else if (token === "--publisher") options.publisher = path.resolve(String(next() || ""));
    else if (token === "--cadence-seconds") options.cadenceSeconds = Number(next());
    else if (token === "--stale-seconds") options.staleSeconds = Number(next());
    else if (token === "--state") assignLanePath(options.statePaths, next());
    else if (token === "--journal") assignLanePath(options.journalPaths, next());
    else if (token === "--help" || token === "-h") {
      console.log("usage: node scripts/capture-trade-review-state.js --archive <dir> [--lanes <file>] [--lane-root <dir>] [--copier <json>] [--publisher <dir>] [--cadence-seconds 300] [--stale-seconds 1200] [--state [<lane>=]<path>] [--journal [<lane>=]<path>]");
      return 0;
    } else if (token) {
      console.error(`unknown argument ${token}`);
      return 2;
    }
  }
  if (!options.archive) {
    console.error("--archive is required: the private folder the rows and the journals are kept in");
    return 2;
  }
  let lanes = [];
  let lanesBase = options.laneRoot || process.cwd();
  if (options.lanes) {
    const config = readJsonIfExists(options.lanes);
    if (!config) {
      console.error(`the lanes file ${options.lanes} could not be read`);
      return 2;
    }
    lanes = Array.isArray(config.lanes) ? config.lanes : [];
    if (!options.laneRoot) lanesBase = path.dirname(path.dirname(options.lanes));
  }
  // No lanes file means this checkout's own lane, which is what a development tree has: the host always names the shared
  // file, so a lane that exists on the host and not in it is a disagreement this script reports rather than guesses at.
  if (!lanes.length) lanes = [{ id: "ftmo-1", root: "." }];
  const enabled = lanes.filter(lane => lane && lane.id && lane.enabled !== false);
  const now = new Date();
  const results = [];
  const findings = [];


  for (const lane of enabled) {
    const id = String(lane.id);
    const own = String(lane.root || ".") === ".";
    const overrideState = options.statePaths[id] || (own ? options.statePaths["*"] : null);
    const overrideJournal = options.journalPaths[id] || (own ? options.journalPaths["*"] : null);
    let laneDir = null;
    if (!overrideState) {
      const resolved = resolveLaneDir(lanesBase, String(lane.root || "."));
      laneDir = resolved.dir;
      if (!laneDir) {
        findings.push({
          kind: "lane_folder_missing",
          severity: "warning",
          lane: id,
          message: `${id}: no lane folder at ${resolved.first} or under three ancestors of it, so nothing was captured for this lane`
        });
        continue;
      }
    }
    const statePath = overrideState || path.join(laneDir, "tmp", "live-trading-trader-state.json");
    const journalPath = overrideJournal || (laneDir ? path.join(laneDir, "tmp", "live-trading-orders.log") : null);
    try {
      const result = captureLane({
        lane: id,
        statePath,
        journalPath,
        archiveDir: options.archive,
        now,
        cadenceSeconds: options.cadenceSeconds,
        staleSeconds: options.staleSeconds
      });
      results.push(result);
      for (const finding of result.findings) findings.push({ ...finding, lane: id });
    } catch (caught) {
      // A capture that throws is a capture failure like any other: it is recorded, the other lanes still run, and the run
      // ends non-zero so the task's own history shows it.
      const status = {
        schema_version: "trade-review-capture-status-v1",
        lane: id,
        taken_at_utc: now.toISOString(),
        ok: false,
        failed: true,
        error: (caught && caught.message) || String(caught),
        findings: [{ kind: "capture_threw", severity: "error", message: `the capture of ${id} threw: ${(caught && caught.message) || caught}` }]
      };
      writeJson(path.join(options.archive, id, "capture", "status.json"), status);
      results.push({ lane: id, ok: false, failed: true, absent: false, status, findings: status.findings, slices: {}, journal: null, firstCaptureUtc: null });
      findings.push({ ...status.findings[0], lane: id });
    }
  }


  const relay = options.copier
    ? captureRelay({ archiveDir: options.archive, copierPath: options.copier, publisherDir: options.publisher, now })
    : null;
  if (relay) for (const finding of relay.findings) findings.push({ ...finding, lane: "relay" });

  const statusFile = path.join(options.archive, "status.json");
  const previousRun = readJsonIfExists(statusFile);
  const global = {
    schema_version: "trade-review-capture-status-v1",
    taken_at_utc: now.toISOString(),
    cadence_seconds: options.cadenceSeconds,
    stale_seconds: options.staleSeconds,
    archive: options.archive,
    runs: (Number(previousRun && previousRun.runs) || 0) + 1,
    lanes: results.map(result => ({
      lane: result.lane,
      ok: result.ok,
      failed: result.failed,
      absent: result.absent,
      state_age_seconds: result.status.state ? result.status.state.age_seconds : null,
      new_events: result.status.state ? result.status.state.new_events : null,
      events_archived: result.status.state ? result.status.state.events_archived : null,
      journal: result.status.journal
        ? {
          offset: result.status.journal.offset,
          size: result.status.journal.size,
          actions: result.status.journal.actions,
          resets: result.status.journal.resets,
          chunks: result.status.journal.chunks
        }
        : null,
      findings: result.findings.map(finding => finding.kind)
    })),
    findings,
    relay: relay ? relay.status : null,
    // The evidence's own beginning, per lane and per source. A run that found no regression says nothing about the events
    // rolled away before its first capture, and this is where that limit is stated rather than left to be inferred.
    completeness: {
      note: "what the evidence covers, per source - never a claim that nothing is missing",
      per_lane: results.map(result => ({
        lane: result.lane,
        captures: result.status.captures || null,
        first_capture_utc: result.firstCaptureUtc || null,
        rows_evidence_begins_utc: result.firstCaptureUtc || null,
        journal_bytes_archived: result.status.journal ? result.status.journal.offset : null,
        journal_first_line_utc: result.status.journal ? result.status.journal.first_line_utc : null,
        journal_resets: result.status.journal ? result.status.journal.resets : null,
        cannot_cover: "rows the ring buffer had already rolled away before this lane's first capture, and any journal byte the trader's file no longer holds"
      }))
    }
  };
  writeJson(statusFile, global);


  for (const result of results) {
    const state = result.status.state || {};
    const slices = Object.entries(result.slices || {})
      .map(([slice, entry]) => `${slice} ${entry.rows} rows / ${entry.events_archived} events`)
      .join(", ");
    const journal = result.status.journal;
    const journalText = journal
      ? ` · journal ${journal.offset}/${journal.size} B in ${journal.chunks} chunk(s), ${journal.actions.open || 0} open / ${journal.actions.modify || 0} modify / ${journal.actions.cancel || 0} cancel / ${journal.actions.close || 0} close`
      : "";
    console.log(`capture: ${result.lane} ${state.absent ? "no state file" : state.failed ? `state unreadable (${state.error})` : slices || "no reporting rows"}${journalText}`);
    for (const finding of result.findings) console.log(`capture: ${String(finding.severity).toUpperCase()} ${finding.kind} ${finding.message}`);
  }
  if (relay) {
    const document = relay.status.document;
    const copied = relay.status.new_document ? "a new copy was archived" : "unchanged since the last archived copy";
    const originals = relay.status.originals;
    console.log(`capture: relay ${document ? `${document.bytes} B sha256 ${document.sha256.slice(0, 12)}... (${copied})` : "no document read"} · ${originals.rows} original-risk row(s) archived, ${originals.new_rows} new, ${originals.rows_missing_stop_price} without a stated stop, ${originals.unmatched_closed} closed trade(s) with no mapping`);
    for (const finding of relay.findings) console.log(`capture: ${String(finding.severity).toUpperCase()} ${finding.kind} ${finding.message}`);
  }
  console.log(`capture: ${results.length} lane(s), archive ${options.archive}, cadence ${options.cadenceSeconds}s, run ${global.runs}`);
  const failed = results.some(result => result.failed) || Boolean(relay && relay.findings.some(finding => finding.kind === "relay_unreadable"));
  return failed ? 1 : 0;
}

if (require.main === module) process.exitCode = main();

module.exports = {
  captureLane,
  captureJournal,
  captureRelay,
  countJournalActions,
  loadEventIndex,
  main,
  resolveLaneDir,
  ACTION_SLICE,
  DEFAULT_CADENCE_SECONDS,
  DEFAULT_STALE_SECONDS,
  JOURNAL_ACTIONS,
  SLICES
};

