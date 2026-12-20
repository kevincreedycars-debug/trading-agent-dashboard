"use strict";

/**
 * Bounded archive-index probe for the four authorised release-calendar URLs.
 *
 *   node scripts/build_release_calendar_archive_probe.js --probe     ask the Internet Archive CDX index and write the file
 *   node scripts/build_release_calendar_archive_probe.js --check     recompute every count from the committed captures
 *
 * `data/usd-layer1-backtester/release-calendar-collection-v1.json` records the D-3 authorisation and the milestone that
 * follows it: one archived copy of each authorised schedule page, captured before the session whose knowledge is being
 * reconstructed. Its bounded availability check of 2026-12-15 found a public archive route for all four URLs but proved
 * no per-session coverage. This probe measures that coverage from the archive's own index: for each of the 521 session
 * cutoffs in `data/usd-layer1-inputs/window-v1.json`, does at least one 200-status HTML capture of the schedule page
 * exist strictly before that cutoff?
 *
 * What it does not do, and must never appear to do: it fetches no schedule page body, reads no release date, and stages
 * no row (`rows_staged: 0`). A capture existing before a cutoff is necessary for the inventory on card BT-201 and is not
 * sufficient: the row still has to come from the pre-cutoff page itself, under the freshness rule that card BT-102 waits
 * on. A session with no pre-cutoff capture is a candidate `NO_CAPTURE`, not an empty calendar.
 *
 * Research only. Reads the window and the archive index; writes only
 * `data/usd-layer1-backtester/release-calendar-archive-probe-v1.json`.
 */

const fs = require("node:fs");
const path = require("node:path");
const https = require("node:https");

const ROOT = path.resolve(__dirname, "..");
const WINDOW_PATH = "data/usd-layer1-inputs/window-v1.json";
const OUT_PATH = "data/usd-layer1-backtester/release-calendar-archive-probe-v1.json";
const SCHEMA_VERSION = "usd-l1-release-calendar-archive-probe-v1";
const CDX_ENDPOINT = "https://web.archive.org/cdx/search/cdx";
const QUERY_FROM = "20240601";
const QUERY_TO = "20261220";

/** The four URLs owner decision D-3 authorised, in the order the PA-1 package lists them (D1). */
const SOURCES = Object.freeze([
  Object.freeze({ id: "bls_cpi", authority: "U.S. Bureau of Labor Statistics", release_family: ["CPI", "core CPI"], url: "https://www.bls.gov/schedule/news_release/cpi.htm" }),
  Object.freeze({ id: "bls_employment_situation", authority: "U.S. Bureau of Labor Statistics", release_family: ["Employment Situation"], url: "https://www.bls.gov/schedule/news_release/empsit.htm" }),
  Object.freeze({ id: "bea_schedule", authority: "U.S. Bureau of Economic Analysis", release_family: ["advance GDP", "Personal Income and Outlays", "PCE"], url: "https://www.bea.gov/news/schedule" }),
  Object.freeze({ id: "fed_fomc_calendar", authority: "Board of Governors of the Federal Reserve System", release_family: ["FOMC statement"], url: "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm" })
]);

function readJson(relative) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/^\uFEFF/, ""));
}

/** `2024-12-02T05:00:00.000Z` -> `20241202050000`, the 14-digit form CDX timestamps take. */
function compactStamp(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(String(iso));
  if (!match) throw new Error(`not an ISO instant: ${iso}`);
  return `${match[1]}${match[2]}${match[3]}${match[4]}${match[5]}${match[6]}`;
}

/** `20241202050000` -> `2024-12-02T05:00:00Z`. */
function isoFromStamp(stamp) {
  const s = String(stamp);
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(8, 10)}:${s.slice(10, 12)}:${s.slice(12, 14)}Z`;
}

/** The path a CDX `original` names, lower-cased, with the scheme, the host and a trailing slash removed. */
function pathOf(url) {
  const withoutScheme = String(url).replace(/^https?:\/\//i, "");
  const slash = withoutScheme.indexOf("/");
  if (slash < 0) return "";
  return withoutScheme.slice(slash).replace(/\/+$/, "").toLowerCase();
}

/** Sort, de-duplicate and keep only captures of the target page itself. */
function keepTargetCaptures(rows, targetUrl) {
  const wanted = pathOf(targetUrl);
  const byStamp = new Map();
  rows.forEach((row) => {
    const timestamp = String(row && row.timestamp ? row.timestamp : "");
    if (!/^\d{14}$/.test(timestamp)) return;
    if (pathOf(row.original) !== wanted) return;
    if (!byStamp.has(timestamp)) {
      byStamp.set(timestamp, [timestamp, String(row.digest || ""), Number(row.length || 0)]);
    }
  });
  return Array.from(byStamp.values()).sort((left, right) => (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0));
}

/** Index of the last capture strictly before a compact cutoff stamp, or -1 when none exists. */
function lastCaptureBefore(captures, cutoffStamp) {
  let low = 0;
  let high = captures.length - 1;
  let found = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (captures[mid][0] < cutoffStamp) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return found;
}

/** Every count this probe publishes, computed from the captures and the window and nothing else. */
function summarise(windowDoc, sourceCaptures) {
  const sessions = (windowDoc.sessions || []).map((session) => ({
    date: session.date,
    cutoff: compactStamp(session.cutoff_at_utc)
  }));
  const firstCutoff = sessions.length ? sessions[0].cutoff : null;
  const sources = SOURCES.map((source) => {
    const captures = sourceCaptures[source.id] || [];
    let covered = 0;
    let firstWithout = null;
    let lastWithout = null;
    sessions.forEach((session) => {
      if (lastCaptureBefore(captures, session.cutoff) >= 0) covered += 1;
      else {
        if (firstWithout === null) firstWithout = session.date;
        lastWithout = session.date;
      }
    });
    return {
      id: source.id,
      authority: source.authority,
      release_family: source.release_family.slice(),
      url: source.url,
      captures_total: captures.length,
      first_capture_utc: captures.length ? isoFromStamp(captures[0][0]) : null,
      last_capture_utc: captures.length ? isoFromStamp(captures[captures.length - 1][0]) : null,
      captures_before_first_cutoff: firstCutoff ? captures.filter((capture) => capture[0] < firstCutoff).length : 0,
      sessions_with_a_pre_cutoff_capture: covered,
      sessions_without_a_pre_cutoff_capture: sessions.length - covered,
      first_session_without_a_capture: firstWithout,
      last_session_without_a_capture: lastWithout
    };
  });

  const bySession = sessions.map((session) => SOURCES.reduce((count, source) => (
    count + (lastCaptureBefore(sourceCaptures[source.id] || [], session.cutoff) >= 0 ? 1 : 0)
  ), 0));
  const histogram = { "0": 0, "1": 0, "2": 0, "3": 0, "4": 0 };
  bySession.forEach((count) => { histogram[String(count)] += 1; });

  const coverage = {
    sessions: sessions.length,
    sources: SOURCES.length,
    sessions_with_all_four_sources: histogram["4"],
    sessions_with_no_source: histogram["0"],
    sessions_by_sources_covering: histogram,
    by_source: sources.reduce((accumulator, source) => {
      accumulator[source.id] = {
        with_capture: source.sessions_with_a_pre_cutoff_capture,
        without_capture: source.sessions_without_a_pre_cutoff_capture
      };
      return accumulator;
    }, {})
  };
  return { sessions, sources, coverage };
}

function findingsFor(sources, coverage) {
  const perSource = sources.map((source) => (
    `${source.id}: ${source.sessions_with_a_pre_cutoff_capture} of ${coverage.sessions} session cutoffs have a capture before them ` +
    `(${source.captures_total} captures indexed, ${source.captures_before_first_cutoff} before the first cutoff).`
  ));
  const missing = sources
    .filter((source) => source.sessions_without_a_pre_cutoff_capture > 0)
    .map((source) => `${source.id} ${source.sessions_without_a_pre_cutoff_capture}`);
  return perSource.concat([
    `${coverage.sessions_with_all_four_sources} of ${coverage.sessions} sessions are reached by a pre-cutoff capture from all four sources.`,
    `${coverage.sessions_with_no_source} of ${coverage.sessions} sessions have no pre-cutoff capture from any of the four sources.`,
    "A capture before a cutoff is the route the inventory on BT-201 needs; it is not a release row: no page body was read and no row is staged.",
    missing.length
      ? `Sessions without a pre-cutoff capture from at least one source: ${missing.join(", ")}.`
      : "Every source reaches every session cutoff."
  ]);
}

function buildArtefact({ windowDoc, sourceCaptures, probedAtUtc, durationMs }) {
  const { sessions, sources, coverage } = summarise(windowDoc, sourceCaptures);
  const listed = windowDoc.sessions || [];
  const firstSession = listed[0] || null;
  const lastSession = listed[listed.length - 1] || null;
  return {
    schema_version: SCHEMA_VERSION,
    label:
      "Bounded archive-index probe for the four authorised release-calendar URLs: how many captures the Internet Archive holds, " +
      "and how many of the 521 session cutoffs a capture strictly before the cutoff reaches. No schedule page was read and no release row is staged.",
    research_only: true,
    status: "PROBED_ARCHIVE_INDEX_NO_ROWS_STAGED",
    rows_staged: 0,
    authorised_by:
      "owner decision D-3: proceed with historical release-calendar collection through the existing authorised sources and preserve evidence of what was known before each cutoff, including schedule changes",
    probed_at_utc: probedAtUtc,
    probe_duration_ms: durationMs,
    probed_from: "this checkout, the Internet Archive CDX index over plain HTTPS; no credentials, no purchase, no account",
    query: {
      endpoint: CDX_ENDPOINT,
      from: QUERY_FROM,
      to: QUERY_TO,
      filters: ["statuscode:200", "mimetype:text/html"],
      fields: ["timestamp", "original", "digest", "length"],
      note: "one query per URL; the rows are the archive's own index entries for that exact page path"
    },
    window: {
      source: WINDOW_PATH,
      sessions: sessions.length,
      first_session: firstSession ? firstSession.date : null,
      last_session: lastSession ? lastSession.date : null,
      first_cutoff_at_utc: firstSession ? firstSession.cutoff_at_utc : null,
      last_cutoff_at_utc: lastSession ? lastSession.cutoff_at_utc : null,
      cutoff_rule: "each session's own cutoff_at_utc from window-v1.json (05:00 Europe/London); a capture counts only when its instant is strictly before that cutoff",
      capture_instant: "the CDX timestamp, recorded by the archive to the second"
    },
    sources: sources.map((source) => Object.assign({}, source, { captures: sourceCaptures[source.id] || [] })),
    coverage,
    findings: findingsFor(sources, coverage),
    what_this_does_not_establish: [
      "that any release was due on a given morning: no page body was read and no row is staged",
      "that a pre-cutoff capture states the release date: the inventory on BT-201 reads the page itself",
      "that a capture satisfies the freshness rule: the rule on BT-102 is still an owner decision",
      "that a session without a capture has no release: it is a candidate NO_CAPTURE and its event state stays unknown"
    ],
    next_action:
      "Run the per-session inventory on BT-201 from these captures: read each pre-cutoff page, stage a row only where that page itself states the release date, " +
      "record the capture instant, page last-modified value and digest, and record NO_CAPTURE where no pre-cutoff capture exists."
  };
}

function httpsGet(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { "User-Agent": "trading-agent-dashboard release-calendar archive probe (read-only)" } }, (response) => {
      if (response.statusCode < 200 || response.statusCode >= 300) {
        response.resume();
        const error = new Error(`${url} answered ${response.statusCode}`);
        error.statusCode = response.statusCode;
        reject(error);
        return;
      }
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => resolve(body));
    }).on("error", reject);
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The archive answers 429 or 503 when it is busy; a bounded backoff retries only those two statuses. */
async function httpsGetWithRetry(url, attempts = 5) {
  let lastError = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await httpsGet(url);
    } catch (error) {
      lastError = error;
      const retryable = error && (error.statusCode === 429 || error.statusCode === 503 || error.code === "ECONNRESET");
      if (!retryable) throw error;
      await sleep(4000 * (attempt + 1));
    }
  }
  throw lastError;
}

async function probeSource(source) {
  const query = [
    `url=${encodeURIComponent(source.url.replace(/^https?:\/\//i, ""))}`,
    `from=${QUERY_FROM}`,
    `to=${QUERY_TO}`,
    "output=json",
    "filter=statuscode:200",
    "filter=mimetype:text/html",
    "fl=timestamp,original,digest,length"
  ].join("&");
  const body = await httpsGetWithRetry(`${CDX_ENDPOINT}?${query}`);
  const parsed = JSON.parse(body);
  const rows = parsed.slice(1).map((row) => ({ timestamp: row[0], original: row[1], digest: row[2], length: row[3] }));
  return keepTargetCaptures(rows, source.url);
}

async function probe() {
  const started = Date.now();
  const windowDoc = readJson(WINDOW_PATH);
  const sourceCaptures = {};
  for (const source of SOURCES) {
    sourceCaptures[source.id] = await probeSource(source);
    await sleep(1500);
  }
  return buildArtefact({
    windowDoc,
    sourceCaptures,
    probedAtUtc: new Date(started).toISOString(),
    durationMs: Date.now() - started
  });
}

/** Recompute every published count from the committed file's own captures and window. */
function check(committed) {
  const windowDoc = readJson(WINDOW_PATH);
  const sourceCaptures = {};
  (committed.sources || []).forEach((source) => { sourceCaptures[source.id] = source.captures || []; });
  const { sources, coverage } = summarise(windowDoc, sourceCaptures);
  const problems = [];
  if (committed.schema_version !== SCHEMA_VERSION) problems.push(`schema_version is ${committed.schema_version}`);
  if (committed.rows_staged !== 0) problems.push("rows_staged must stay 0: this probe stages no row");
  if (committed.window.sessions !== (windowDoc.sessions || []).length) problems.push("window.sessions no longer matches window-v1.json");
  sources.forEach((source, index) => {
    const stored = (committed.sources || [])[index];
    ["captures_total", "sessions_with_a_pre_cutoff_capture", "sessions_without_a_pre_cutoff_capture", "captures_before_first_cutoff"].forEach((field) => {
      if (!stored || stored[field] !== source[field]) {
        problems.push(`${source.id}.${field} is ${stored ? stored[field] : "missing"} but recomputes to ${source[field]}`);
      }
    });
  });
  if (JSON.stringify(committed.coverage) !== JSON.stringify(coverage)) problems.push("coverage does not recompute from the committed captures");
  return problems;
}

async function main() {
  const mode = process.argv.includes("--check") ? "check" : process.argv.includes("--probe") ? "probe" : null;
  if (!mode) {
    console.error("usage: node scripts/build_release_calendar_archive_probe.js --probe | --check");
    process.exit(2);
  }
  const target = path.join(ROOT, OUT_PATH);
  if (mode === "check") {
    if (!fs.existsSync(target)) {
      console.error(`${OUT_PATH} is missing; run with --probe to write it`);
      process.exit(1);
    }
    const committed = JSON.parse(fs.readFileSync(target, "utf8"));
    const problems = check(committed);
    if (problems.length) {
      console.error([`${OUT_PATH} does not recompute from its own captures:`, ...problems.map((problem) => `  - ${problem}`)].join("\n"));
      process.exit(1);
    }
    console.log(
      `${OUT_PATH} recomputes: ${committed.window.sessions} sessions, ${committed.coverage.sessions_with_all_four_sources} reached by all four sources, ` +
      `${committed.rows_staged} rows staged`
    );
    return;
  }
  const artefact = await probe();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify(artefact, null, 2)}\n`);
  console.log(`wrote ${OUT_PATH}`);
  console.log(
    `sessions ${artefact.coverage.sessions} | all four sources ${artefact.coverage.sessions_with_all_four_sources} | none ` +
    `${artefact.coverage.sessions_with_no_source} | rows staged ${artefact.rows_staged} | ${artefact.probe_duration_ms} ms`
  );
  artefact.sources.forEach((source) => {
    console.log(
      `  ${source.id}: ${source.captures_total} captures, ${source.sessions_with_a_pre_cutoff_capture} of ${artefact.coverage.sessions} sessions reached`
    );
  });
}

module.exports = {
  SOURCES,
  SCHEMA_VERSION,
  OUT_PATH,
  WINDOW_PATH,
  compactStamp,
  keepTargetCaptures,
  lastCaptureBefore,
  summarise,
  buildArtefact,
  check
};

if (require.main === module) {
  main().catch((error) => {
    console.error(error && error.stack ? error.stack : String(error));
    process.exit(1);
  });
}
