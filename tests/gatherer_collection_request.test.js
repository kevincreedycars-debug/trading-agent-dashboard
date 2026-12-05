"use strict";

/**
 * The full-window DGS2 collection request.
 *
 * Dataset version 3 holds six of the 521 requested sessions. These tests pin the request to the artefacts it is
 * drawn from - the window, the reviewed assignment configuration, the slice's own ALFRED rule and the sealed
 * identities - and pin the two claims that must never drift: the request is staged and not authorised while the
 * configuration withholds the flags, and it claims no collection. They also pin the refusals, so a re-rendered
 * request cannot quietly name a different window, a different target version or a status the configuration does
 * not support. Nothing here fetches, writes to storage or edits the dataset file: its bytes are hashed before and
 * after.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const {
  REQUEST_PATH,
  DOC_PATH,
  DATASET_FILE,
  CONFIG_FILE,
  COLLECTION_FLAGS,
  STORED_DATASET_VERSION,
  NEXT_DATASET_VERSION,
  buildRequest,
  assessRequest,
  renderDoc,
} = require("../lib/layer1_backtesting/gatherer_collection_request");
const { inputs } = require("../scripts/build_gatherer_collection_request");

const ROOT = path.join(__dirname, "..");
const readText = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf8");
const readJson = (relative) => JSON.parse(readText(relative));
const clone = (value) => JSON.parse(JSON.stringify(value));
const sha256 = (buffer) => crypto.createHash("sha256").update(buffer).digest("hex");

const SOURCE = inputs();
const REQUEST = buildRequest(SOURCE);
const COMMITTED = readJson(REQUEST_PATH);
const DOC = readText(DOC_PATH);

test("the request names the whole window, not the six sessions that happen to be stored", () => {
  assert.equal(REQUEST.research_only, true);
  assert.equal(REQUEST.window.total_sessions, SOURCE.windowDoc.sessions.length);
  assert.equal(REQUEST.window.total_sessions, 521);
  assert.equal(REQUEST.window.first_session, "2024-12-02");
  assert.equal(REQUEST.window.last_session, "2026-11-30");
  assert.equal(REQUEST.window.cutoff_local, "05:00");
  assert.equal(REQUEST.window.cutoff_zone, "Europe/London");
  // The held set is the sealed one, and the gap is exactly the rest of the window.
  assert.equal(REQUEST.held.sessions, 6);
  assert.equal(REQUEST.held.set_sha256, SOURCE.seal.storage.set_sha256);
  assert.equal(REQUEST.gap.sessions, 515);
  assert.equal(REQUEST.gap.held_plus_missing, 521);
  assert.equal(REQUEST.gap.first_missing, "2024-12-02");
  assert.equal(REQUEST.gap.last_missing, "2026-11-20");
  const byYear = Object.values(REQUEST.gap.by_year).reduce((total, count) => total + count, 0);
  assert.equal(byYear, REQUEST.gap.sessions);
  // Every held session is a session of the window; nothing is invented on either side.
  for (const date of REQUEST.held.session_dates) {
    assert.ok(SOURCE.windowDoc.sessions.some((entry) => entry.date === date), `${date} is not a session of the window`);
  }
});

test("the request asks for the next version and keeps version 3 readable", () => {
  assert.equal(REQUEST.held.dataset_version, STORED_DATASET_VERSION);
  assert.equal(REQUEST.target.dataset_version, NEXT_DATASET_VERSION);
  assert.equal(REQUEST.target.dataset_version, REQUEST.held.dataset_version + 1);
  assert.deepEqual(REQUEST.target.versions_kept_readable, [1, 2, STORED_DATASET_VERSION]);
  assert.ok(REQUEST.command.includes(`--package-version ${NEXT_DATASET_VERSION}`));
  assert.ok(REQUEST.command.includes("--window-start 2024-12-02"));
  assert.ok(REQUEST.command.includes("--window-end 2026-11-30"));
  assert.match(REQUEST.command_note, /printed, not run/);
});

test("the request is staged, and says so because the reviewed configuration withholds authorisation", () => {
  assert.equal(REQUEST.status, "STAGED_NOT_AUTHORISED");
  assert.equal(REQUEST.collected, false);
  assert.equal(REQUEST.authority.authorises_bulk_collection, false);
  assert.deepEqual(REQUEST.authority.blocked_by, COLLECTION_FLAGS);
  for (const flag of COLLECTION_FLAGS) assert.equal(REQUEST.authority.flags[flag], false);
  assert.equal(REQUEST.authority.source, CONFIG_FILE);
  assert.match(REQUEST.authority.note, /does not authorise a window wider than the six-session slice/);

  // The status is computed from the flags, not typed: authorising every flag in a copy of the configuration
  // moves the request to the other state without the builder being edited.
  const authorised = clone(SOURCE);
  for (const flag of COLLECTION_FLAGS) authorised.config.first_slice[flag] = true;
  const open = buildRequest(authorised);
  assert.equal(open.status, "AUTHORISED_NOT_STARTED");
  assert.deepEqual(open.authority.blocked_by, []);
  assert.equal(open.collected, false);

  // ...and one flag left false is enough to keep it staged, naming that flag alone.
  const partly = clone(SOURCE);
  for (const flag of COLLECTION_FLAGS) partly.config.first_slice[flag] = true;
  partly.config.first_slice.supabase_write_authorised = false;
  assert.equal(buildRequest(partly).status, "STAGED_NOT_AUTHORISED");
  assert.deepEqual(buildRequest(partly).authority.blocked_by, ["supabase_write_authorised"]);
});

test("the ALFRED bound comes from the slice's own rule, and the declared leads are named rather than widened", () => {
  assert.equal(REQUEST.alfred.series_id, "DGS2");
  assert.equal(REQUEST.alfred.observation_start, "2024-11-25");
  assert.equal(REQUEST.alfred.observation_end, "2026-11-30");
  assert.equal(REQUEST.alfred.realtime_start, "2024-12-02");
  assert.equal(REQUEST.alfred.requests, 1);
  assert.match(REQUEST.alfred.realtime_bound_rule, /05:00 Europe\/London input cutoff/);
  // Three leads exist in the repository; the request repeats them and widens none of them.
  assert.equal(REQUEST.declared_leads.slice_observation_lead_days, 7);
  assert.equal(REQUEST.declared_leads.window_collection_lead_days, SOURCE.windowDoc.collection.lead_days);
  assert.equal(REQUEST.declared_leads.window_collection_lead_start, SOURCE.windowDoc.collection.start);
  assert.equal(
    REQUEST.declared_leads.assignment_warmup_start,
    SOURCE.config.period.warmup.us_nominal_rates.retrieval_start
  );
  assert.equal(REQUEST.declared_leads.assignment_warmup_business_days, 20);
  assert.match(REQUEST.declared_leads.note, /none is widened here/);
});

test("the request asks for a collection and claims none: packaging is not readiness", () => {
  assert.equal(REQUEST.collected, false);
  assert.match(REQUEST.collected_note, /no FRED or ALFRED call is made/);
  const ids = REQUEST.acceptance.map((item) => item.id);
  assert.deepEqual(ids, ["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9"]);
  const byId = Object.fromEntries(REQUEST.acceptance.map((item) => [item.id, item]));
  assert.match(byId.A1.detail, /521 sessions/);
  assert.match(byId.A1.detail, /no session is dropped to raise the count/);
  assert.match(byId.A2.detail, /`stored_level.value` is a number/);
  assert.match(byId.A3.detail, /never zero-filled and never carried forward/);
  assert.match(byId.A4.detail, /`clock_verified` stays false/);
  assert.match(byId.A5.detail, /one of the nine declared H1 inputs/);
  assert.match(byId.A8.detail, /`package_ids_source: storage_read`/);
  // The refusals include the two that matter most: no overwrite of version 3, no invented values.
  assert.ok(REQUEST.refusals.some((line) => /version 3 is not overwritten/.test(line)));
  assert.ok(REQUEST.refusals.some((line) => /no value is invented/.test(line)));
  assert.ok(REQUEST.what_this_does_not_establish.some((line) => /521 packaged sessions are 521 ready mornings/.test(line)));
  assert.equal(REQUEST.open_questions.length, 3);
  assert.deepEqual(
    REQUEST.open_questions.map((item) => item.id),
    ["Q1", "Q2", "Q3"]
  );
});

test("assessRequest refuses a request that has drifted from the files, or that claims more than it can know", () => {
  assert.deepEqual(assessRequest(REQUEST, SOURCE), { ok: true, problems: [] });

  const gapDrift = clone(REQUEST);
  gapDrift.gap.sessions = 514;
  const gap = assessRequest(gapDrift, SOURCE);
  assert.equal(gap.ok, false);
  assert.ok(gap.problems.some((line) => /is not the window minus the held sessions/.test(line)));

  const yearDrift = clone(REQUEST);
  yearDrift.gap.by_year["2025"] = 260;
  assert.ok(assessRequest(yearDrift, SOURCE).problems.some((line) => /per-year counts do not add up/.test(line)));

  const heldDrift = clone(REQUEST);
  heldDrift.held.set_sha256 = "0".repeat(64);
  assert.ok(assessRequest(heldDrift, SOURCE).problems.some((line) => /not the seal's digest/.test(line)));

  const retargeted = clone(REQUEST);
  retargeted.target.dataset_version = STORED_DATASET_VERSION;
  retargeted.command = retargeted.command.replace("--package-version 4", "--package-version 3");
  retargeted.request_sha256 = sha256(
    JSON.stringify(Object.fromEntries(Object.entries(retargeted).filter(([key]) => key !== "request_sha256")))
  );
  const version = assessRequest(retargeted, SOURCE);
  assert.equal(version.ok, false);
  assert.ok(version.problems.some((line) => /does not follow/.test(line)));

  const overclaimed = clone(REQUEST);
  overclaimed.status = "AUTHORISED_NOT_STARTED";
  assert.ok(assessRequest(overclaimed, SOURCE).problems.some((line) => /while the configuration's flags say/.test(line)));

  const collectedClaim = clone(REQUEST);
  collectedClaim.collected = true;
  assert.ok(assessRequest(collectedClaim, SOURCE).problems.some((line) => /claims a collection/.test(line)));

  const retampered = clone(REQUEST);
  retampered.request_sha256 = "1".repeat(64);
  assert.ok(assessRequest(retampered, SOURCE).problems.some((line) => /digest does not reproduce/.test(line)));
});

test("the committed request and doc are a fresh render, and the doc carries the same limits as the JSON", () => {
  assert.deepEqual(COMMITTED, REQUEST);
  const text = DOC.replace(/\r\n/g, "\n");
  assert.equal(text, renderDoc({ request: REQUEST }));
  assert.match(text, /STAGED_NOT_AUTHORISED/);
  assert.match(text, /6 of 521/);
  assert.match(text, /515/);
  assert.match(text, /Target \*\*version 4\*\*/);
  for (const flag of COLLECTION_FLAGS) assert.ok(text.includes(flag), `the doc omits ${flag}`);
  assert.ok(text.includes(REQUEST.alfred.observation_start));
  assert.ok(text.includes(REQUEST.command));
  assert.match(text, /not a ready morning/);
  assert.match(text, /0 of 8 series ready/);
});

test("building the request leaves the dataset file byte for byte as committed", () => {
  const before = sha256(fs.readFileSync(path.join(ROOT, DATASET_FILE)));
  buildRequest(inputs());
  const after = sha256(fs.readFileSync(path.join(ROOT, DATASET_FILE)));
  assert.equal(after, before);
  assert.match(REQUEST.refusals.find((line) => line.includes(DATASET_FILE)), /not rewritten by hand/);
});
