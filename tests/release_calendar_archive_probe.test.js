"use strict";

/**
 * The bounded archive-index probe for the release calendar.
 *
 * These tests hold the probe to what it claims: counts that recompute from its own committed captures, a capture that
 * counts only when it is strictly before the session's cutoff, a capture kept only for the target page path, and a
 * probe that stages no release row. They also run the offline `--check`, so a committed file whose numbers drift from
 * its captures fails here as well as in the script.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const probe = require("../scripts/build_release_calendar_archive_probe");

const ROOT = path.join(__dirname, "..");
const COMMITTED = JSON.parse(fs.readFileSync(path.join(ROOT, probe.OUT_PATH), "utf8"));
const WINDOW = JSON.parse(fs.readFileSync(path.join(ROOT, probe.WINDOW_PATH), "utf8"));

test("the probe stages no row and names the route it measured, not a release date", () => {
  assert.equal(COMMITTED.schema_version, probe.SCHEMA_VERSION);
  assert.equal(COMMITTED.rows_staged, 0);
  assert.equal(COMMITTED.status, "PROBED_ARCHIVE_INDEX_NO_ROWS_STAGED");
  assert.equal(COMMITTED.research_only, true);
  assert.match(COMMITTED.authorised_by, /D-3/);
  assert.equal(COMMITTED.sources.length, 4);
  assert.equal(COMMITTED.window.sessions, WINDOW.sessions.length);
  assert.ok(COMMITTED.what_this_does_not_establish.some((line) => /no page body was read and no row is staged/i.test(line)));
  // Nothing that looks like a release date or a release row is stored: a capture is a timestamp, a digest and a length.
  COMMITTED.sources.forEach((source) => {
    source.captures.forEach((capture) => {
      assert.equal(capture.length, 3, `${source.id} carries a capture in the timestamp, digest, length shape`);
      assert.match(capture[0], /^\d{14}$/);
    });
  });
});

test("every count recomputes from the committed captures and the committed window", () => {
  assert.deepEqual(probe.check(COMMITTED), []);
  const sourceCaptures = {};
  COMMITTED.sources.forEach((source) => { sourceCaptures[source.id] = source.captures; });
  const recomputed = probe.summarise(WINDOW, sourceCaptures);
  assert.deepEqual(recomputed.coverage, COMMITTED.coverage);
  recomputed.sources.forEach((source, index) => {
    const stored = COMMITTED.sources[index];
    ["captures_total", "sessions_with_a_pre_cutoff_capture", "sessions_without_a_pre_cutoff_capture", "captures_before_first_cutoff"].forEach((field) => {
      assert.equal(stored[field], source[field], `${source.id}.${field}`);
    });
  });
  const histogramTotal = Object.values(COMMITTED.coverage.sessions_by_sources_covering).reduce((sum, count) => sum + count, 0);
  assert.equal(histogramTotal, WINDOW.sessions.length);
  assert.equal(
    COMMITTED.coverage.sessions_with_all_four_sources + COMMITTED.coverage.sessions_with_no_source <= WINDOW.sessions.length,
    true
  );
});

test("a capture counts only when it is strictly before the cutoff", () => {
  const captures = [["20241202045959", "A", 1], ["20241202050000", "B", 2], ["20241202050001", "C", 3]];
  assert.equal(probe.lastCaptureBefore(captures, "20241202050000"), 0, "the capture one second earlier is the last one before the cutoff");
  assert.equal(probe.lastCaptureBefore(captures, "20241202045959"), -1, "a capture at the cutoff is not before it");
  assert.equal(probe.lastCaptureBefore(captures, "20241202050001"), 1, "a capture in the cutoff second is still not before it");
  assert.equal(probe.lastCaptureBefore([], "20241202050000"), -1);
  assert.equal(probe.compactStamp("2024-12-02T05:00:00.000Z"), "20241202050000");
  assert.equal(probe.compactStamp("2024-07-01T04:00:00.000Z"), "20240701040000");
});

test("only captures of the target page path are kept, sorted and de-duplicated", () => {
  const rows = [
    { timestamp: "20241110022915", original: "https://www.bls.gov/schedule/news_release/cpi.htm", digest: "B", length: "13238" },
    { timestamp: "20241001182219", original: "http://bls.gov/schedule/news_release/cpi.htm/", digest: "A", length: "18403" },
    { timestamp: "20241110022915", original: "https://www.bls.gov/schedule/news_release/cpi.htm?x=1", digest: "B", length: "13238" },
    { timestamp: "20241112000000", original: "https://www.bls.gov/schedule/news_release/empsit.htm", digest: "C", length: "1" },
    { timestamp: "not-a-stamp", original: "https://www.bls.gov/schedule/news_release/cpi.htm", digest: "D", length: "1" }
  ];
  const kept = probe.keepTargetCaptures(rows, "https://www.bls.gov/schedule/news_release/cpi.htm");
  assert.deepEqual(kept, [
    ["20241001182219", "A", 18403],
    ["20241110022915", "B", 13238]
  ]);
});

test("the committed probe reproduces offline with --check", () => {
  const result = spawnSync(process.execPath, [path.join(ROOT, "scripts", "build_release_calendar_archive_probe.js"), "--check"], {
    cwd: ROOT,
    encoding: "utf8"
  });
  assert.equal(result.status, 0, `--check must pass, it said: ${result.stdout}${result.stderr}`);
  assert.match(`${result.stdout}${result.stderr}`, /0 rows staged/);
});
