/**
 * The 05:00 macro as-of frame: identity, and the one property that makes it admissible.
 *
 * The frame is local evidence (backtester/tmp/, ignored), so the first block only checks the committed
 * artefacts that describe it and always runs. When the frame and its acquisition cache are present the
 * later blocks re-derive, from the cached FRED bytes, that no value in the frame was published after the
 * cutoff it is attached to - the same question the DXY lane's lookahead test asks of a price.
 *
 * Node's built-in runner: `node --test tests/macro_asof_frame.test.js`.
 */
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const inputs = require("../backtester/lib/usd_layer1_backtester/inputs");
const { MACRO_SERIES, MACRO_WINDOW } = require("../backtester/lib/usdsession/macro_series");
const { resolveSession } = require("../backtester/lib/usd_session_engine_interface");

const ROOT = path.resolve(__dirname, "..");
const SUMMARY_PATH = path.join(ROOT, "data", "research", "usd-session", "macro-asof-frame-summary.json");
const INVENTORY_PATH = path.join(ROOT, "data", "research", "usd-session", "macro-data-inventory.json");
const CACHE_DIR = path.join(ROOT, "backtester", "tmp", "usdsession-macro-cache");

const summary = JSON.parse(fs.readFileSync(SUMMARY_PATH, "utf8"));
const inventory = JSON.parse(fs.readFileSync(INVENTORY_PATH, "utf8"));
const frameExists = fs.existsSync(inputs.FRAME_PATH);

function weekdayCount(fromDate, toDate) {
  const from = Date.parse(`${fromDate}T00:00:00Z`);
  const to = Date.parse(`${toDate}T00:00:00Z`);
  if (to <= from) return 0;
  let count = 0;
  for (let ms = from + 86400000; ms <= to; ms += 86400000) {
    const day = new Date(ms).getUTCDay();
    if (day !== 0 && day !== 6) count += 1;
  }
  return count;
}

test("the committed summary and inventory describe the same frame", () => {
  assert.equal(summary.rows, 725);
  assert.equal(summary.columns, 22);
  assert.equal(summary.start, MACRO_WINDOW.start);
  assert.equal(summary.end, MACRO_WINDOW.end);
  assert.equal(summary.frame_path, "backtester/tmp/usdsession-macro-asof-frame.json");
  assert.equal(inventory.schema_version, "usd-session-macro-data-inventory-v1");
  assert.equal(inventory.asof_frame.rows, summary.rows);
  assert.equal(inventory.asof_frame.columns, summary.columns);
  assert.equal(inventory.asof_frame.sha256, summary.frame_sha256);
  assert.equal(inventory.asof_frame.path, summary.frame_path);
  assert.equal(inventory.series.length, 22, "every declared series is in the inventory");
  // Two alignments exist and both are declared per series; nothing is aligned by a fixed offset.
  const alignments = new Set(MACRO_SERIES.map((entry) => entry.publication.alignment));
  assert.deepEqual([...alignments].sort(), ["business_days", "h10_weekly_monday"]);
  // The H.10 rule is the only one whose publication time was verified on the publisher's page.
  for (const entry of MACRO_SERIES) {
    if (entry.publication.alignment === "h10_weekly_monday") assert.equal(entry.publication.timing_verified, true);
    else assert.equal(entry.publication.timing_verified, false, `${entry.key} must not claim a verified clock`);
  }
});

test("the frame's shape and per-column missingness are the committed ones", { skip: !frameExists && "frame not built in this checkout" }, () => {
  const frame = inputs.readFrame();
  assert.equal(frame.rows.length, summary.rows);
  assert.equal(frame.columns.length, summary.columns);
  assert.equal(frame.rows[0].date, summary.start);
  assert.equal(frame.rows[frame.rows.length - 1].date, summary.end);
  assert.deepEqual(frame.columns.slice().sort(), Object.keys(summary.per_column_missing).sort());
  for (const key of frame.columns) {
    const missing = frame.rows.filter((row) => row.values[key] === null || row.values[key] === undefined).length;
    assert.equal(missing, summary.per_column_missing[key], `${key} missingness drifted from the committed summary`);
  }
});

test("every row's cutoff is the session's own 05:00 London instant", { skip: !frameExists && "frame not built in this checkout" }, () => {
  const frame = inputs.readFrame();
  const offsets = {};
  for (const row of frame.rows) {
    const session = resolveSession(Date.parse(`${row.date}T00:00:00Z`));
    assert.equal(row.cutoff_at_utc, session.cutoff_at_utc, `${row.date} cutoff`);
    assert.equal(row.cutoff_offset, session.cutoff_offset_abbrev, `${row.date} offset`);
    assert.ok(
      ["04:00:00.000Z", "05:00:00.000Z"].includes(row.cutoff_at_utc.slice(11)),
      `${row.date} is not on a London wall clock`
    );
    offsets[row.cutoff_offset] = (offsets[row.cutoff_offset] || 0) + 1;
  }
  // Both seasons must appear, or the frame was built with a fixed offset rather than a zone.
  assert.ok(offsets.BST > 0 && offsets.GMT > 0, `both seasons must appear, saw ${JSON.stringify(offsets)}`);
});

test("no value in the frame was published after its row's cutoff", { skip: !(frameExists && fs.existsSync(CACHE_DIR)) && "frame or acquisition cache absent" }, () => {
  const frame = inputs.readFrame();
  const lookups = new Map();
  for (const entry of MACRO_SERIES) {
    const file = path.join(CACHE_DIR, `${entry.key}.json`);
    if (!fs.existsSync(file)) continue;
    const observations = JSON.parse(fs.readFileSync(file, "utf8"))
      .observations.filter((observation) => /^\d{4}-\d{2}-\d{2}$/.test(observation.date) && observation.value !== null)
      .sort((left, right) => (left.date < right.date ? -1 : 1));
    lookups.set(entry.key, { entry, observations });
  }
  assert.ok(lookups.size >= 20, `expected the cache to carry the declared series, found ${lookups.size}`);

  /**
   * The as-of date each family's rule selects, derived here from the declared alignment rather than read
   * out of the frame, so the frame's own staleness column is not trusted to prove itself.
   */
  function asOfDate(entry, row) {
    const rowDate = row.date;
    if (entry.publication.alignment === "h10_weekly_monday") {
      const dayMs = Date.parse(`${rowDate}T00:00:00Z`);
      const weekday = (new Date(dayMs).getUTCDay() + 6) % 7; // 0 = Monday
      let mondayMs = dayMs - weekday * 86400000;
      for (let step = 0; step < 8; step += 1) {
        const releaseMs = instantForLocalTime(mondayMs, 16, 15, "America/New_York");
        if (releaseMs <= Date.parse(row.cutoff_at_utc)) return dayStamp(mondayMs - 86400000);
        mondayMs -= 7 * 86400000;
      }
      throw new Error(`no H.10 release within eight weeks of ${rowDate}`);
    }
    const lag = Number(entry.publication.declared_lag_business_days ?? 1);
    let ms = Date.parse(`${rowDate}T00:00:00Z`);
    for (let remaining = lag; remaining > 0; ) {
      ms -= 86400000;
      const day = new Date(ms).getUTCDay();
      if (day !== 0 && day !== 6) remaining -= 1;
    }
    return dayStamp(ms);
  }

  let checked = 0;
  const violations = [];
  for (const row of frame.rows) {
    for (const [key, { entry, observations }] of lookups) {
      const value = row.values[key];
      if (value === null || value === undefined) continue;
      const asOf = asOfDate(entry, row);
      let used = null;
      for (const observation of observations) {
        if (observation.date <= asOf) used = observation;
        else break;
      }
      if (!used) {
        violations.push({ date: row.date, key, kind: "value with no observation at or before the as-of date", as_of: asOf });
        continue;
      }
      if (used.value !== value) {
        violations.push({ date: row.date, key, kind: "value is not the newest observation at the as-of date", frame: value, cache: used.value, observation_date: used.date, as_of: asOf });
      }
      const computed = weekdayCount(used.date, row.date);
      if (row.staleness_business_days[key] !== computed) {
        violations.push({ date: row.date, key, kind: "recorded staleness is not the weekday count from the print", recorded: row.staleness_business_days[key], computed });
      }
      // The observation used may never be dated after the as-of date. For the weekly H.10 release that is
      // the Sunday before the last Monday release, which also means it can never be the observation dated
      // on or after the cutoff - the leak this whole file exists to exclude.
      if (used.date > asOf) violations.push({ date: row.date, key, kind: "observation is newer than the as-of date", observation_date: used.date, as_of: asOf });
      checked += 1;
    }
  }
  assert.equal(violations.length, 0, `frame admissibility violations (${violations.length}): ${JSON.stringify(violations.slice(0, 5))}`);
  assert.ok(checked > 14000, `expected ~14500 cells to check, checked ${checked}`);
});

const dayStamp = (ms) => new Date(ms).toISOString().slice(0, 10);
const { instantForLocalTime } = require("../backtester/lib/usd_session_engine_interface");


test("the frame covers the selected backtest's 521 sessions up to its own end, and names the rest", () => {
  const window = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "usd-layer1-inputs", "window-v1.json"), "utf8"));
  const dates = window.sessions.map((session) => (typeof session === "string" ? session : session.date)).sort();
  assert.equal(dates.length, 521);
  const inside = dates.filter((date) => date >= MACRO_WINDOW.start && date <= MACRO_WINDOW.end);
  const after = dates.filter((date) => date > MACRO_WINDOW.end);
  // The requested period runs to 2026-11-30 but the frame, like run-v1, ends on 2026-10-12. The sessions
  // after that date are counted rather than dropped: they are waiting for the frame to be extended.
  assert.equal(inside.length + after.length, 521);
  assert.ok(inside.length > 480, `expected most of the 521 sessions inside the frame, got ${inside.length}`);
  assert.equal(after[0], "2026-10-13");
  assert.equal(after[after.length - 1], "2026-11-30");
  assert.ok(fs.existsSync(INVENTORY_PATH));
});



