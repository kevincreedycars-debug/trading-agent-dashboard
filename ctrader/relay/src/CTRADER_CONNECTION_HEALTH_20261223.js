// The copier's connection record: one small file that states whether the cTrader connection is working, since when,
// how long each failure lasted, and what ended it.
//
// Why it exists: on 2026-12-19 the copier's scheduled task reported 0 for every run while the process inside it
// exited 1, and the health file went on saying `ok` because it is only written by a poll that finished. The one
// question nobody could answer from the files on the host was "how long was the copier unable to reach cTrader, and
// did it come back by itself?". This record answers that: it is written by a copier or snapshot run whether it
// succeeded or failed, so a failure is recorded at the moment it happens rather than inferred afterwards.
//
// The record is a state, not a log: `state` with the instant it began, the outage that is open if one is, and the
// last fifty closed outages. A closed outage carries its own start, end, duration and what recovered it (the token
// refresh, a reconnect, a later run's fresh connection), so a reader needs nothing but this file to state the
// copier's downtime for a day. Nothing here holds a credential: a code and a short cleaned message only.
"use strict";

const fsDefault = require("node:fs");
const path = require("node:path");

const CONNECTION_HEALTH_SCHEMA = 1;
// A day holds 1440 polls; fifty outages is many times the number of times the connection has failed in a day, and
// the record stays a few kilobytes so a scheduled task can rewrite it every minute without cost.
const OUTAGE_LIMIT = 50;
const MESSAGE_LIMIT = 200;

function iso(ms) {
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function roundSeconds(ms) {
  return Math.round(ms / 100) / 10;
}

// A message is written to a file the reviewer and the dashboard read, so it is cut to one line and a fixed length.
// Codes and messages from this relay carry no token or URL; the cut is for shape, not for secrecy.
function cleanMessage(value) {
  if (value === undefined || value === null) return null;
  const text = String(value).replace(/\s+/g, " ").trim();
  if (!text) return null;
  return text.length > MESSAGE_LIMIT ? `${text.slice(0, MESSAGE_LIMIT - 1)}…` : text;
}

function cleanCode(value) {
  if (value === undefined || value === null) return null;
  const text = String(value).replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, 64);
  return text || null;
}

function emptyRecord() {
  return {
    schema: CONNECTION_HEALTH_SCHEMA,
    version: null,
    updated_utc: null,
    state: "unknown",
    since_utc: null,
    last_attempt_utc: null,
    last_attempt: null,
    last_success_utc: null,
    last_failure_utc: null,
    last_failure: null,
    last_recovery: null,
    consecutive_failures: 0,
    failures_total: 0,
    recoveries_total: 0,
    refreshes_total: 0,
    last_refresh_utc: null,
    open_outage: null,
    outages: []
  };
}

// The file is rewritten whole and renamed into place, so a task stopped mid-write leaves the previous record.
function writeRecord({ path: file, fs = fsDefault, record }) {
  if (!file) return null;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  fs.renameSync(temporary, file);
  return record;
}

// A record that is absent is not an error: the first run writes the first record. A record that will not parse is
// reported so the caller can say so, and is then replaced rather than preserved: it is a state file, not evidence.
function readConnectionHealth({ path: file, fs = fsDefault } = {}) {
  if (!file) return { ok: false, value: null, error: new Error("no connection health path") };
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") return { ok: true, value: null, missing: true };
    return { ok: false, value: null, error };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { ok: false, value: null, error: new Error(`${file} does not contain JSON`) };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, value: null, error: new Error(`${file} is not a connection record`) };
  }
  return { ok: true, value: { ...emptyRecord(), ...parsed } };
}

// One attempt recorded. `ok` is whether the copier (or the snapshot read) reached cTrader and finished its work;
// `phase` says which step it was (`connect`, `reconnect`, `poll`, `read`), `code` and `message` say why it failed,
// `refreshed` says the access token was renewed on the way, and `recoveredBy` names what ended an outage.
function recordConnectionOutcome({
  path: file,
  fs = fsDefault,
  now = () => Date.now(),
  ok,
  phase = null,
  source = null,
  code = null,
  message = null,
  refreshed = false,
  recoveredBy = null,
  version = null
} = {}) {
  if (!file) return { record: null, wrote: false, transition: null };
  const nowMs = now();
  const at = iso(nowMs);
  const opened = readConnectionHealth({ path: file, fs });
  const record = opened.ok && opened.value ? opened.value : emptyRecord();
  if (version) record.version = version;

  const failure = {
    utc: at,
    phase: phase ? String(phase) : null,
    source: source ? String(source) : null,
    code: cleanCode(code),
    message: cleanMessage(message)
  };
  record.last_attempt_utc = at;
  record.last_attempt = { ...failure, ok: ok === true };

  let transition = null;
  if (ok === true) {
    if (record.state === "failing") {
      const open = record.open_outage && typeof record.open_outage === "object" ? record.open_outage : null;
      const startedMs = open ? Date.parse(open.started_utc || "") : Number.NaN;
      const closed = {
        started_utc: open ? open.started_utc : record.since_utc || null,
        ended_utc: at,
        duration_seconds: Number.isFinite(startedMs) ? Math.max(0, roundSeconds(nowMs - startedMs)) : null,
        failed_attempts: open ? Number(open.failed_attempts) || 0 : 0,
        first_code: open ? open.first_code || null : null,
        first_message: open ? open.first_message || null : null,
        recovered_by: recoveredBy || phase || "recovery",
        refreshed: refreshed === true
      };
      record.outages = Array.isArray(record.outages) ? record.outages : [];
      record.outages.push(closed);
      if (record.outages.length > OUTAGE_LIMIT) record.outages = record.outages.slice(-OUTAGE_LIMIT);
      record.recoveries_total = (Number(record.recoveries_total) || 0) + 1;
      record.last_recovery = { utc: at, ...closed };
      record.open_outage = null;
      record.state = "ok";
      record.since_utc = at;
      record.consecutive_failures = 0;
      transition = { from: "failing", to: "ok", outage: closed };
    } else if (record.state !== "ok") {
      record.state = "ok";
      record.since_utc = at;
      record.consecutive_failures = 0;
      transition = { from: "unknown", to: "ok", outage: null };
    }
    record.last_success_utc = at;
  } else {
    record.last_failure_utc = at;
    record.last_failure = failure;
    record.consecutive_failures = (Number(record.consecutive_failures) || 0) + 1;
    record.failures_total = (Number(record.failures_total) || 0) + 1;
    if (record.state !== "failing") {
      record.state = "failing";
      record.since_utc = at;
      record.open_outage = {
        started_utc: at,
        failed_attempts: 0,
        first_code: failure.code,
        first_message: failure.message,
        first_phase: failure.phase,
        first_source: failure.source
      };
      transition = { from: opened.ok && opened.value ? opened.value.state || "unknown" : "unknown", to: "failing", outage: null };
    }
    if (record.open_outage && typeof record.open_outage === "object") {
      record.open_outage.failed_attempts = (Number(record.open_outage.failed_attempts) || 0) + 1;
    }
  }
  if (refreshed === true) {
    record.refreshes_total = (Number(record.refreshes_total) || 0) + 1;
    record.last_refresh_utc = at;
  }
  record.updated_utc = at;
  record.schema = CONNECTION_HEALTH_SCHEMA;
  writeRecord({ path: file, fs, record });
  return { record, wrote: true, transition };
}

// What the record says about one stretch of time, in the terms a review states a day in: the outages that overlap
// the stretch, each clipped to it, the downtime they add up to, and whether the connection was working at its end.
// An outage still open is clipped the same way, so one that began before the stretch still counts for the minutes
// of it that fall inside, and an outage that began after the stretch is not counted against it.
function outageWindow(record, { fromMs, toMs } = {}) {
  const source = record && typeof record === "object" ? { ...emptyRecord(), ...record } : emptyRecord();
  const from = Number.isFinite(Number(fromMs)) ? Number(fromMs) : null;
  const to = Number.isFinite(Number(toMs)) ? Number(toMs) : null;
  const spans = [];
  for (const outage of Array.isArray(source.outages) ? source.outages : []) {
    if (!outage || typeof outage !== "object") continue;
    const startedMs = Date.parse(outage.started_utc || "");
    const endedMs = Date.parse(outage.ended_utc || "");
    if (!Number.isFinite(startedMs)) continue;
    spans.push({ outage, startedMs, endedMs: Number.isFinite(endedMs) ? endedMs : null });
  }
  if (source.open_outage && typeof source.open_outage === "object") {
    const startedMs = Date.parse(source.open_outage.started_utc || "");
    if (Number.isFinite(startedMs)) spans.push({ outage: source.open_outage, startedMs, endedMs: null });
  }
  const rows = [];
  let openAtEnd = false;
  let downtimeMs = 0;
  for (const span of spans) {
    const stillOpen = span.endedMs === null;
    const endMs = stillOpen ? (to !== null ? to : null) : span.endedMs;
    if (to !== null && span.startedMs > to) continue;
    if (from !== null && endMs !== null && endMs < from) continue;
    const clipStart = from !== null ? Math.max(span.startedMs, from) : span.startedMs;
    const clipEnd = to !== null ? Math.min(endMs !== null ? endMs : to, to) : endMs;
    const overlapMs = clipEnd !== null ? Math.max(0, clipEnd - clipStart) : 0;
    downtimeMs += overlapMs;
    if (stillOpen && (to === null || span.startedMs <= to)) openAtEnd = true;
    rows.push({
      started_utc: span.outage.started_utc || null,
      ended_utc: stillOpen ? null : span.outage.ended_utc || null,
      duration_seconds: span.outage.duration_seconds === undefined ? null : span.outage.duration_seconds,
      overlap_seconds: roundSeconds(overlapMs),
      failed_attempts: Number(span.outage.failed_attempts) || 0,
      first_code: span.outage.first_code || null,
      first_message: span.outage.first_message || null,
      recovered_by: stillOpen ? null : span.outage.recovered_by || null,
      refreshed: span.outage.refreshed === true,
      open: stillOpen
    });
  }
  const lastSuccessMs = Date.parse(source.last_success_utc || "");
  const recoveredInWindow = rows.some((row) => !row.open) || (Number.isFinite(lastSuccessMs) && (to === null || lastSuccessMs <= to));
  const stateAtEnd = openAtEnd ? "failing" : recoveredInWindow ? "ok" : "unknown";
  return {
    from_utc: from !== null ? iso(from) : null,
    to_utc: to !== null ? iso(to) : null,
    state_at_end: stateAtEnd,
    open_at_end: openAtEnd,
    outages: rows,
    outage_count: rows.length,
    downtime_seconds: roundSeconds(downtimeMs),
    last_success_utc: source.last_success_utc,
    last_failure_utc: source.last_failure_utc,
    last_recovery_utc: source.last_recovery ? source.last_recovery.utc : null,
    last_refresh_utc: source.last_refresh_utc,
    consecutive_failures: Number(source.consecutive_failures) || 0,
    failures_total: Number(source.failures_total) || 0,
    recoveries_total: Number(source.recoveries_total) || 0,
    refreshes_total: Number(source.refreshes_total) || 0,
    current_state: source.state,
    updated_utc: source.updated_utc
  };
}

// The retry a connection failure is given before the run gives up: the same attempt, tried again after a wait that
// grows with each failure (5s, then 10s), so a refused token endpoint or a dropped socket is not a whole minute's
// outage when a second try would have worked. The caller records each failed attempt through onFailure.
async function retryAttempts({
  attempt,
  attempts = 3,
  delayMs = 5000,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = () => Date.now(),
  onFailure = () => {}
} = {}) {
  if (typeof attempt !== "function") throw new TypeError("attempt must be a function");
  const total = Number.isInteger(attempts) && attempts > 0 ? attempts : 1;
  let lastError = null;
  for (let index = 1; index <= total; index += 1) {
    try {
      const value = await attempt(index);
      return { ok: true, value, attempts: index, error: null };
    } catch (error) {
      lastError = error;
      try {
        onFailure({ attempt: index, attempts: total, error, atMs: now() });
      } catch (callbackError) {
        // A reporting callback must not turn a retry into a crash.
      }
      if (index < total) await sleep(delayMs * index);
    }
  }
  return { ok: false, value: null, attempts: total, error: lastError };
}

module.exports = {
  CONNECTION_HEALTH_SCHEMA,
  OUTAGE_LIMIT,
  MESSAGE_LIMIT,
  emptyRecord,
  cleanMessage,
  cleanCode,
  readConnectionHealth,
  recordConnectionOutcome,
  outageWindow,
  retryAttempts
};
