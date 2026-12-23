// The copier's connection record: what it says when a connection fails, when it recovers, and what it states about a
// day a review asks for. Every test writes to a directory of its own under the temp folder.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const health = require("./CTRADER_CONNECTION_HEALTH_20261223.js");

function tempFile(name = "connection-health.json") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ctrader-connection-health-"));
  return path.join(dir, name);
}

function at(text) {
  return Date.parse(text);
}

test("the first success writes a record that says ok and since when", () => {
  const file = tempFile();
  const when = at("2026-12-23T08:00:00.000Z");
  const result = health.recordConnectionOutcome({ path: file, now: () => when, ok: true, phase: "connect", source: "copier", version: "copier-20261223.1" });
  assert.equal(result.wrote, true);
  assert.equal(result.transition.to, "ok");
  const record = health.readConnectionHealth({ path: file }).value;
  assert.equal(record.schema, health.CONNECTION_HEALTH_SCHEMA);
  assert.equal(record.state, "ok");
  assert.equal(record.version, "copier-20261223.1");
  assert.equal(record.since_utc, "2026-12-23T08:00:00.000Z");
  assert.equal(record.last_success_utc, "2026-12-23T08:00:00.000Z");
  assert.equal(record.last_attempt.ok, true);
  assert.equal(record.consecutive_failures, 0);
  assert.deepEqual(record.outages, []);
  assert.equal(record.open_outage, null);
});

test("a failure opens an outage and a later success closes it with its duration and what recovered it", () => {
  const file = tempFile();
  health.recordConnectionOutcome({ path: file, now: () => at("2026-12-23T08:00:00.000Z"), ok: true, phase: "poll", source: "copier" });
  const failed = health.recordConnectionOutcome({
    path: file,
    now: () => at("2026-12-23T08:01:00.000Z"),
    ok: false,
    phase: "connect",
    source: "copier",
    code: "refresh_failed",
    message: "the token endpoint answered 503"
  });
  assert.equal(failed.transition.to, "failing");
  let record = health.readConnectionHealth({ path: file }).value;
  assert.equal(record.state, "failing");
  assert.equal(record.since_utc, "2026-12-23T08:01:00.000Z");
  assert.equal(record.failures_total, 1);
  assert.equal(record.open_outage.started_utc, "2026-12-23T08:01:00.000Z");
  assert.equal(record.open_outage.first_code, "refresh_failed");
  assert.equal(record.outages.length, 0);

  const recovered = health.recordConnectionOutcome({
    path: file,
    now: () => at("2026-12-23T08:06:30.000Z"),
    ok: true,
    phase: "reconnect",
    source: "copier",
    refreshed: true,
    recoveredBy: "reconnect"
  });
  assert.equal(recovered.transition.from, "failing");
  record = health.readConnectionHealth({ path: file }).value;
  assert.equal(record.state, "ok");
  assert.equal(record.open_outage, null);
  assert.equal(record.recoveries_total, 1);
  assert.equal(record.refreshes_total, 1);
  assert.equal(record.last_refresh_utc, "2026-12-23T08:06:30.000Z");
  assert.equal(record.outages.length, 1);
  const outage = record.outages[0];
  assert.equal(outage.started_utc, "2026-12-23T08:01:00.000Z");
  assert.equal(outage.ended_utc, "2026-12-23T08:06:30.000Z");
  assert.equal(outage.duration_seconds, 330);
  assert.equal(outage.failed_attempts, 1);
  assert.equal(outage.first_code, "refresh_failed");
  assert.equal(outage.recovered_by, "reconnect");
  assert.equal(outage.refreshed, true);
  assert.equal(record.last_recovery.duration_seconds, 330);
  assert.equal(record.last_success_utc, "2026-12-23T08:06:30.000Z");
});

test("a repeated failure keeps the same open outage and counts the attempts", () => {
  const file = tempFile();
  const first = at("2026-12-23T08:01:00.000Z");
  health.recordConnectionOutcome({ path: file, now: () => first, ok: false, phase: "connect", source: "copier", code: "token_endpoint_unreachable", message: "the token endpoint could not be reached" });
  health.recordConnectionOutcome({ path: file, now: () => at("2026-12-23T08:01:05.000Z"), ok: false, phase: "connect", source: "copier", code: "token_endpoint_unreachable", message: "second try" });
  health.recordConnectionOutcome({ path: file, now: () => at("2026-12-23T08:02:00.000Z"), ok: false, phase: "poll", source: "copier", code: "socket_closed", message: "socket_closed" });
  const record = health.readConnectionHealth({ path: file }).value;
  assert.equal(record.state, "failing");
  assert.equal(record.since_utc, "2026-12-23T08:01:00.000Z");
  assert.equal(record.consecutive_failures, 3);
  assert.equal(record.failures_total, 3);
  assert.equal(record.open_outage.started_utc, "2026-12-23T08:01:00.000Z");
  assert.equal(record.open_outage.failed_attempts, 3);
  assert.equal(record.open_outage.first_code, "token_endpoint_unreachable");
  assert.equal(record.last_failure.code, "socket_closed");
  assert.equal(record.last_failure.message, "socket_closed");
});

test("a corrupt record is replaced rather than preserved, and a missing one is not an error", () => {
  const file = tempFile();
  const missing = health.readConnectionHealth({ path: file });
  assert.equal(missing.ok, true);
  assert.equal(missing.value, null);
  assert.equal(missing.missing, true);
  fs.writeFileSync(file, "{not json", "utf8");
  const corrupt = health.readConnectionHealth({ path: file });
  assert.equal(corrupt.ok, false);
  const written = health.recordConnectionOutcome({ path: file, now: () => at("2026-12-23T09:00:00.000Z"), ok: true, phase: "poll", source: "copier" });
  assert.equal(written.wrote, true);
  const record = health.readConnectionHealth({ path: file }).value;
  assert.equal(record.state, "ok");
  assert.equal(record.last_success_utc, "2026-12-23T09:00:00.000Z");
});

test("a message is cut to one line and a fixed length, and a code is cleaned", () => {
  const file = tempFile();
  const long = `${"a".repeat(400)}\nsecond line`;
  health.recordConnectionOutcome({ path: file, now: () => at("2026-12-23T09:00:00.000Z"), ok: false, phase: "poll", source: "copier", code: "socket closed!!", message: long });
  const record = health.readConnectionHealth({ path: file }).value;
  assert.equal(record.last_failure.code, "socketclosed");
  assert.equal(record.last_failure.message.length, health.MESSAGE_LIMIT);
  assert.equal(record.last_failure.message.includes("\n"), false);
  assert.equal(record.last_failure.message.endsWith("…"), true);
});

test("no path records nothing at all", () => {
  const result = health.recordConnectionOutcome({ path: null, now: () => at("2026-12-23T09:00:00.000Z"), ok: false, phase: "poll" });
  assert.equal(result.wrote, false);
  assert.equal(result.record, null);
});

test("a day states the outages that fall in it, clipped to it, and that the connection was working at its end", () => {
  const file = tempFile();
  // A closed outage on the 22nd, a closed outage on the 23rd, and a third outside both.
  health.recordConnectionOutcome({ path: file, now: () => at("2026-12-22T06:00:00.000Z"), ok: false, phase: "connect", source: "copier", code: "refresh_failed" });
  health.recordConnectionOutcome({ path: file, now: () => at("2026-12-22T06:10:00.000Z"), ok: true, phase: "connect", source: "copier", refreshed: true, recoveredBy: "token_refresh" });
  health.recordConnectionOutcome({ path: file, now: () => at("2026-12-23T07:24:10.000Z"), ok: false, phase: "poll", source: "copier", code: "refresh_failed" });
  health.recordConnectionOutcome({ path: file, now: () => at("2026-12-23T07:30:10.000Z"), ok: false, phase: "poll", source: "copier", code: "refresh_failed" });
  health.recordConnectionOutcome({ path: file, now: () => at("2026-12-23T07:40:10.000Z"), ok: true, phase: "poll", source: "copier", refreshed: true });
  const record = health.readConnectionHealth({ path: file }).value;
  const day = health.outageWindow(record, { fromMs: at("2026-12-23T00:00:00.000Z"), toMs: at("2026-12-23T23:59:59.000Z") });
  assert.equal(day.outage_count, 1);
  assert.equal(day.outages[0].started_utc, "2026-12-23T07:24:10.000Z");
  assert.equal(day.outages[0].ended_utc, "2026-12-23T07:40:10.000Z");
  assert.equal(day.outages[0].duration_seconds, 960);
  assert.equal(day.outages[0].overlap_seconds, 960);
  assert.equal(day.outages[0].failed_attempts, 2);
  assert.equal(day.outages[0].refreshed, true);
  assert.equal(day.downtime_seconds, 960);
  assert.equal(day.open_at_end, false);
  assert.equal(day.state_at_end, "ok");
  // The 22nd holds its own outage alone.
  const previous = health.outageWindow(record, { fromMs: at("2026-12-22T00:00:00.000Z"), toMs: at("2026-12-22T23:59:59.000Z") });
  assert.equal(previous.outage_count, 1);
  assert.equal(previous.outages[0].recovered_by, "token_refresh");
  assert.equal(previous.downtime_seconds, 600);
  assert.equal(previous.state_at_end, "ok");
});

test("an outage that began before the stretch is clipped to the stretch, and one still open counts up to the end", () => {
  const file = tempFile();
  health.recordConnectionOutcome({ path: file, now: () => at("2026-12-23T22:00:00.000Z"), ok: false, phase: "connect", source: "copier", code: "socket_closed" });
  const record = health.readConnectionHealth({ path: file }).value;
  const nextDay = health.outageWindow(record, { fromMs: at("2026-12-24T00:00:00.000Z"), toMs: at("2026-12-24T06:00:00.000Z") });
  assert.equal(nextDay.outage_count, 1);
  assert.equal(nextDay.outages[0].open, true);
  assert.equal(nextDay.outages[0].ended_utc, null);
  assert.equal(nextDay.outages[0].overlap_seconds, 21600);
  assert.equal(nextDay.open_at_end, true);
  assert.equal(nextDay.state_at_end, "failing");
  // A stretch that ends before the failure holds none of it and cannot say the connection was working.
  const earlier = health.outageWindow(record, { fromMs: at("2026-12-23T00:00:00.000Z"), toMs: at("2026-12-23T12:00:00.000Z") });
  assert.equal(earlier.outage_count, 0);
  assert.equal(earlier.downtime_seconds, 0);
  assert.equal(earlier.state_at_end, "unknown");
});

test("the record keeps the last fifty outages and drops the oldest", () => {
  const file = tempFile();
  let ms = at("2026-12-01T00:00:00.000Z");
  for (let index = 0; index < health.OUTAGE_LIMIT + 2; index += 1) {
    ms += 60000;
    health.recordConnectionOutcome({ path: file, now: () => ms, ok: false, phase: "poll", source: "copier", code: "socket_closed" });
    ms += 60000;
    health.recordConnectionOutcome({ path: file, now: () => ms, ok: true, phase: "poll", source: "copier" });
  }
  const record = health.readConnectionHealth({ path: file }).value;
  assert.equal(record.outages.length, health.OUTAGE_LIMIT);
  assert.equal(record.failures_total, health.OUTAGE_LIMIT + 2);
  assert.equal(record.recoveries_total, health.OUTAGE_LIMIT + 2);
  assert.equal(record.outages[0].started_utc, "2026-12-01T00:05:00.000Z");
});

test("a retry tries again after a growing wait and reports each failed attempt", async () => {
  const waits = [];
  const failures = [];
  const sleep = async (ms) => { waits.push(ms); };
  let tries = 0;
  const result = await health.retryAttempts({
    attempts: 3,
    delayMs: 5000,
    sleep,
    now: () => at("2026-12-23T08:00:00.000Z"),
    onFailure: (info) => failures.push(info.attempt),
    attempt: async () => {
      tries += 1;
      if (tries < 3) {
        const error = new Error("the token endpoint could not be reached");
        error.code = "token_endpoint_unreachable";
        throw error;
      }
      return "connected";
    }
  });
  assert.equal(result.ok, true);
  assert.equal(result.value, "connected");
  assert.equal(result.attempts, 3);
  assert.deepEqual(failures, [1, 2]);
  assert.deepEqual(waits, [5000, 10000]);
});

test("a retry that never succeeds returns the last error and the count it made", async () => {
  const result = await health.retryAttempts({
    attempts: 2,
    delayMs: 1,
    sleep: async () => {},
    attempt: async (index) => {
      const error = new Error(`failed ${index}`);
      error.code = "connection_refused";
      throw error;
    }
  });
  assert.equal(result.ok, false);
  assert.equal(result.attempts, 2);
  assert.equal(result.error.code, "connection_refused");
  assert.equal(result.error.message, "failed 2");
});
