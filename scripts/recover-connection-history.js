// Whether each account's terminal was connected over a reporting day, read out of the publisher's own commit history.
//
//   node scripts/recover-connection-history.js --from 2026-12-09T00:00:00Z --until 2026-12-09T23:00:00Z \
//     --out reports/trade-review/2026-12-09/inputs/data/recovered/connections.json \
//     [--publisher <clone>] [--lanes config/live-trading-lanes.json] [--relay data/live-ctrader-copier.json]
//     [--lead-hours 2] [--max-staleness-minutes 90] [--dry]
//
// The nightly review can only speak about what the accounts published, so a day the terminal spent disconnected is a day
// the review would otherwise describe as quiet. The disconnection is in the archive: every published snapshot states its
// own `terminal.connected` (a lane) or `connection.connected` beside the copier's heartbeat (the relay), and the publisher
// commits every snapshot, so the archive holds one statement per publish. This reads them - and nothing else: no broker,
// no network, no order function, a read-only `git` on the same clone `recover-trade-history.js` reads.
//
// It writes samples, not verdicts. Whether a stretch with no published read is an outage or a publisher falling behind is
// decided in `lib/trade_review_connections.js`, where the account's own trades and the copier's own last successful poll
// are in hand; this file states only what each commit said, and when.
//
// The walk begins `--lead-hours` before the period's first instant so a stretch that straddles midnight keeps the start
// it really had, and each read is dated by its own `generated_at_utc` - the instant the bridge read the terminal - rather
// than by the commit that carried it. A commit carrying a file older than `--max-staleness-minutes` behind its own date
// is another tool's write over an old copy: it is refused and named, exactly as the trade-history recovery refuses one,
// because a six-week-old copy re-committed tonight is not a statement about tonight. Reads that repeat the same instant
// are one read: the publisher commits each publish, and a re-commit of an unchanged file is not a second sample.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const REPO_ROOT = path.resolve(__dirname, "..");
// A read batch is bounded by bytes rather than by commit count: one lane's snapshot is a couple of megabytes and the
// copier's a couple of hundred kilobytes, so a hundred commits of one file is nothing and a hundred of another is a
// quarter of a gigabyte. Batches are asked for only after `--batch-check` has stated each blob's size.
const BATCH_BYTES = 64 * 1024 * 1024;

function parseArgs(argv) {
  const options = {
    from: null,
    until: null,
    out: null,
    lanes: null,
    relay: "data/live-ctrader-copier.json",
    publisher: process.env.TRADE_REVIEW_PUBLISHER || "D:\\trading-agent-dashboard-codex",
    leadHours: 2,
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
      case "--from": options.from = take(token, next); break;
      case "--until": options.until = take(token, next); break;
      case "--out": options.out = take(token, next); break;
      case "--lanes": options.lanes = take(token, next); break;
      case "--relay": options.relay = take(token, next); break;
      case "--publisher": options.publisher = take(token, next); break;
      case "--lead-hours": options.leadHours = Number(take(token, next)); break;
      case "--max-staleness-minutes": options.maxStalenessMinutes = Number(take(token, next)); break;
      case "--dry": options.dry = true; break;
      default: throw new Error(`${token} is not an option of this script.`);
    }
  }
  if (!/^\d{4}-\d{2}-\d{2}T/.test(options.from || "")) throw new Error("--from names the period's first instant, as an ISO instant.");
  if (!/^\d{4}-\d{2}-\d{2}T/.test(options.until || "")) throw new Error("--until names the newest instant the reads are bounded by, as an ISO instant.");
  if (Date.parse(options.from) > Date.parse(options.until)) throw new Error(`--from ${options.from} is later than --until ${options.until}.`);
  if (!Number.isFinite(options.leadHours) || options.leadHours < 0) throw new Error("--lead-hours names a number of hours, zero or more, to walk back before the period's first instant.");
  if (!Number.isFinite(options.maxStalenessMinutes) || options.maxStalenessMinutes <= 0) throw new Error("--max-staleness-minutes names a positive number of minutes a commit may carry a file older than itself.");
  if (!options.lanes && !options.relay) throw new Error("--lanes names the lanes file whose published snapshots are read, or --relay the copier's document.");
  return options;
}

function git(publisher, args, input) {
  return execFileSync("git", args, { cwd: publisher, maxBuffer: 1024 * 1024 * 1024, input });
}

// Every commit that touched the file, oldest last: its sha and its own date.
function commitsOf(publisher, file, sinceIso, untilIso) {
  const out = git(publisher, ["log", "--all", `--since=${sinceIso}`, `--until=${untilIso}`, "--date=iso-strict", "--pretty=%H%x7c%ad", "--", file]).toString("utf8");
  return out.split("\n").filter(Boolean).map(line => {
    const [sha, at] = line.split("|");
    return { sha, at, ms: Date.parse(at) };
  }).filter(commit => Number.isFinite(commit.ms)).sort((a, b) => a.ms - b.ms);
}

// The blob each commit holds for the file, read in byte-bounded batches: `--batch-check` states every blob's size for one
// process, then `--batch` returns the contents of as many as fit in one buffer. A single `--batch` over a day's commits of
// a two-megabyte snapshot is a quarter of a gigabyte in memory before anything is parsed; batched, the peak is one batch.
function blobsOf(publisher, commits, file) {
  const specs = commits.map(commit => `${commit.sha}:${file}`);
  const checked = git(publisher, ["cat-file", "--batch-check"], Buffer.from(`${specs.join("\n")}\n`, "utf8")).toString("utf8");
  const sizes = new Map();
  for (const line of checked.split("\n").filter(Boolean)) {
    const parts = line.split(" ");
    const size = parts.length >= 3 && parts[1] === "blob" ? Number(parts[2]) : null;
    sizes.set(parts[0], Number.isFinite(size) ? size : null);
  }
  const out = new Map();
  let index = 0;
  while (index < commits.length) {
    const batch = [];
    let bytes = 0;
    while (index < commits.length) {
      const commit = commits[index];
      const size = sizes.get(commit.sha);
      if (batch.length && size !== null && bytes + size > BATCH_BYTES) break;
      batch.push(commit);
      bytes += Number.isFinite(size) ? size : 0;
      index += 1;
    }
    const buffer = git(publisher, ["cat-file", "--batch"], Buffer.from(`${batch.map(commit => `${commit.sha}:${file}`).join("\n")}\n`, "utf8"));
    let at = 0;
    for (const commit of batch) {
      const newline = buffer.indexOf(0x0a, at);
      if (newline === -1) break;
      const parts = buffer.subarray(at, newline).toString("utf8").split(" ");
      at = newline + 1;
      if (parts.length < 3 || parts[1] !== "blob") continue;
      const size = Number(parts[2]);
      out.set(commit.sha, buffer.subarray(at, at + size));
      // The content is followed by one newline that belongs to the batch protocol and not to the blob.
      at += size + 1;
    }
  }
  return out;
}

// What one published snapshot states about its own connection, with the instant of the read that stated it.
function sampleOf(buffer, kind) {
  let doc;
  try {
    doc = JSON.parse(buffer.toString("utf8"));
  } catch {
    return null;
  }
  if (!doc || typeof doc !== "object") return null;
  const bool = value => (value === true ? true : value === false ? false : null);
  const staleAfter = Number.isFinite(Number(doc.stale_after_seconds)) ? Number(doc.stale_after_seconds) : null;
  if (kind === "relay") {
    const heartbeat = doc.copier && doc.copier.heartbeat ? doc.copier.heartbeat : {};
    const health = doc.copier && doc.copier.health ? doc.copier.health : {};
    const connection = doc.connection && typeof doc.connection === "object" ? doc.connection : {};
    return {
      read_at_utc: doc.generated_at_utc || null,
      connected: bool(connection.connected),
      heartbeat_state: heartbeat.state || null,
      last_poll_utc: heartbeat.last_poll_utc || null,
      last_success_utc: heartbeat.last_success_utc || null,
      health_status: health.status || null,
      killed: bool(doc.copier && doc.copier.killed),
      stale_after_seconds: staleAfter
    };
  }
  const terminal = doc.terminal && typeof doc.terminal === "object" ? doc.terminal : {};
  return {
    read_at_utc: doc.generated_at_utc || null,
    connected: bool(terminal.connected),
    trade_allowed: bool(terminal.trade_allowed),
    stale_after_seconds: staleAfter
  };
}

// One account's samples, oldest first: the instant the read states and what it said. A read whose own instant is far
// behind the commit that carried it is another tool's stale copy and is refused; a read repeating an instant already kept
// is the same statement re-committed and is skipped.
function accountSamples({ publisher, file, kind, sinceIso, untilIso, maxStalenessMinutes }) {
  const commits = commitsOf(publisher, file, sinceIso, untilIso);
  const blobs = blobsOf(publisher, commits, file);
  const samples = [];
  const staleReads = [];
  const seen = new Set();
  let unreadable = 0;
  let stated = null;
  for (const commit of commits) {
    const buffer = blobs.get(commit.sha);
    if (!buffer) { unreadable += 1; continue; }
    const sample = sampleOf(buffer, kind);
    const readMs = Date.parse(sample?.read_at_utc || "");
    if (!Number.isFinite(readMs)) { unreadable += 1; continue; }
    const minutesBehind = Math.round((commit.ms - readMs) / 60000);
    if (minutesBehind > maxStalenessMinutes) {
      staleReads.push({ commit: commit.sha, at: commit.at, read_at_utc: sample.read_at_utc, minutes_behind: minutesBehind });
      continue;
    }
    if (seen.has(readMs)) continue;
    seen.add(readMs);
    if (Number.isFinite(sample.stale_after_seconds)) stated = sample.stale_after_seconds;
    samples.push({ ...sample, commit: commit.sha.slice(0, 12) });
  }
  samples.sort((a, b) => Date.parse(a.read_at_utc) - Date.parse(b.read_at_utc));
  return { commits: commits.length, samples, stale_reads: staleReads, unreadable, stale_after_seconds: stated };
}

// The files to read: every enabled lane's published snapshot, and the copier's own document. A parked lane publishes
// nothing, so it has no archive to read and its absence is not a stretch without a read.
function targetsOf(options) {
  const out = [];
  if (options.lanes) {
    const lanesPath = path.isAbsolute(options.lanes) ? options.lanes : path.resolve(REPO_ROOT, options.lanes);
    const doc = JSON.parse(fs.readFileSync(lanesPath, "utf8"));
    for (const row of Array.isArray(doc.lanes) ? doc.lanes : []) {
      if (row.enabled === false) continue;
      const file = row.published || row.feed;
      if (!row.id || !file) continue;
      out.push({ id: String(row.id), label: row.label ? String(row.label) : String(row.id), kind: "lane", file: String(file) });
    }
  }
  if (options.relay) out.push({ id: "relay", label: "cTrader Copy Trader", kind: "relay", file: String(options.relay) });
  return out;
}

function main(argv = process.argv.slice(2), log = message => console.log(message)) {
  const options = parseArgs(argv);
  const fromMs = Date.parse(options.from);
  const untilMs = Date.parse(options.until);
  const walkFrom = new Date(fromMs - options.leadHours * 3600000).toISOString();
  const untilIso = new Date(untilMs).toISOString();
  const accounts = [];
  for (const target of targetsOf(options)) {
    const read = accountSamples({
      publisher: options.publisher,
      file: target.file,
      kind: target.kind,
      sinceIso: walkFrom,
      untilIso,
      maxStalenessMinutes: options.maxStalenessMinutes
    });
    const disconnected = read.samples.filter(sample => sample.connected === false).length;
    const first = read.samples.length ? read.samples[0].read_at_utc : null;
    const last = read.samples.length ? read.samples[read.samples.length - 1].read_at_utc : null;
    log(`${target.id}: ${read.samples.length} read${read.samples.length === 1 ? "" : "s"} of ${target.file} over ${read.commits} commit${read.commits === 1 ? "" : "s"}${first ? `, from ${first} to ${last}` : ""}${disconnected ? `, ${disconnected} stating the connection was down` : read.samples.length ? ", none stating the connection was down" : " (no read in the archive)"}${read.stale_reads.length ? `; ${read.stale_reads.length} commit${read.stale_reads.length === 1 ? "" : "s"} carrying an older file refused` : ""}${read.unreadable ? `; ${read.unreadable} unreadable` : ""}`);
    accounts.push({
      id: target.id,
      label: target.label,
      kind: target.kind,
      file: target.file,
      stale_after_seconds: read.stale_after_seconds,
      commits: read.commits,
      reads: read.samples.length,
      disconnected_reads: disconnected,
      unreadable_reads: read.unreadable,
      oldest_read_utc: first,
      newest_read_utc: last,
      stale_reads: read.stale_reads,
      samples: read.samples
    });
  }
  const doc = {
    schema_version: 1,
    source: {
      publisher: options.publisher,
      method: "git log over a read-only clone of the publisher: one sample per commit that touched the file, dated by the read's own generated_at_utc and refused where the read is older than its commit",
      lead_hours: options.leadHours,
      max_staleness_minutes: options.maxStalenessMinutes,
      lanes_file: options.lanes || null,
      relay_file: options.relay || null
    },
    // `from_utc` is where the walk began - before the period, on purpose - and `report_from_utc` the period's own first
    // instant, so a reader can tell a read taken for the lead from a read inside the report.
    period: { from_utc: walkFrom, to_utc: untilIso, report_from_utc: new Date(fromMs).toISOString() },
    read_at_utc: new Date().toISOString(),
    accounts
  };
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
    console.error(`nothing was read: ${error.message}`);
    process.exit(1);
  }
}

module.exports = { main, parseArgs, commitsOf, blobsOf, sampleOf, accountSamples, targetsOf };
