"use strict";

/**
 * Offline source-specific briefs and the private response import.
 *
 * The brief carries exact dates, previous attempts and expected evidence from the current request and stays
 * UNSENT. Copying a prompt never completes work: the private import refuses a wrong task id, a wrong task
 * version, a prompt-copy-only response, a non-private path, an unhashed evidence entry or a stale request link,
 * and it retains negative results without applying anything to the repository.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  BRIEF_SCHEMA,
  buildSourceBrief,
  renderSourceBrief,
  validateBrief,
  isPrivatePath,
  importPrivateResponse,
} = require("../lib/layer1_backtesting/usd_25f_briefs");
const { buildRequest } = require("../lib/layer1_backtesting/usd_25f_request");
const { inputs } = require("../scripts/build_usd_25f_request");
const { buildDocument } = require("../scripts/build_usd_25f_briefs");

const ROOT = path.join(__dirname, "..");
const REQUEST = buildRequest(inputs());
const clone = (value) => JSON.parse(JSON.stringify(value));

const TASK = buildSourceBrief({
  task_id: "usd-25f-source-check-001",
  task_version: 1,
  title: "USD 25-factor source check for F1",
  owner: "Data Gatherer",
  gap_ids: ["G5", "G16"],
  source: "Cboe VIX",
  request: REQUEST,
  work_items: [
    {
      work_item_id: "work:input:vix",
      observation_id: "input:vix",
      state: "missing",
      reason: "vix has 35 blocked sessions",
      blocks_factors: ["F1", "F14", "F15"],
    },
  ],
  previous_attempts: ["input-status-v1 records 486 of 521 sessions eligible for vix", "no receipt exists at 05:00"],
  expected_evidence: ["per-date list of the 35 blocked sessions with a reason for each", "sha256 of the evidence file"],
});

test("a source-specific brief carries exact dates, previous attempts, expected evidence and stays UNSENT", () => {
  assert.equal(TASK.schema_version, BRIEF_SCHEMA);
  assert.equal(TASK.dispatch_state, "UNSENT");
  assert.equal(TASK.prompt_copied_is_not_completion, true);
  assert.deepEqual(TASK.dates, {
    requested_start: "2024-12-01",
    requested_end: "2026-11-30",
    first_session: "2024-12-02",
    last_session: "2026-11-30",
    sessions: 521,
    cutoff_local: "05:00",
    cutoff_zone: "Europe/London",
    endpoint_rule: REQUEST.dates.decision.endpoint_rule,
  });
  assert.match(TASK.rendered, /Status: \*\*UNSENT\*\*/);
  assert.match(TASK.rendered, /2024-12-02 to 2026-11-30 \(521 sessions\)/);
  assert.match(TASK.rendered, /05:00 Europe\/London/);
  assert.match(TASK.rendered, /input-status-v1 records 486 of 521 sessions/);
  assert.match(TASK.rendered, /per-date list of the 35 blocked sessions/);
  assert.match(TASK.rendered, /Copying this brief is not completing the work/);
  assert.match(TASK.rendered, new RegExp(REQUEST.request_sha256));
  const validation = validateBrief(TASK);
  assert.equal(validation.ok, true, validation.problems.join("; "));

  // A brief without previous attempts or expected evidence is refused, not silently published.
  const empty = clone(TASK);
  empty.previous_attempts = [];
  empty.expected_evidence = [];
  empty.rendered = "";
  assert.equal(validateBrief(empty).ok, false);
  assert.match(validateBrief(empty).problems.join("; "), /previous attempt/);
});

test("the generated document holds all four UNSENT briefs, including the research brief, and no sent state", () => {
  const document = buildDocument();
  assert.match(document, /All four briefs are UNSENT/);
  assert.match(document, /usd-25f-gatherer-dryrun-001 v1/);
  assert.match(document, /usd-25f-v2-gate-001 v1/);
  assert.match(document, /usd-25f-status-consistency-001 v1/);
  assert.match(document, /usd-25f-research-adjudication-001 v1/);
  assert.match(document, /work:g8-unmapped/);
  assert.match(document, /work:g9-f21/);
  assert.match(document, /F21 role and historical vintage/);
  assert.equal((document.match(/Status: \*\*UNSENT\*\*/g) || []).length, 4);
  assert.doesNotMatch(document, /Status: \*\*SENT\*\*/);
  const committed = fs.readFileSync(path.join(ROOT, "docs/orchestration/UNSENT_BRIEFS_20261220.md"), "utf8");
  assert.equal(committed.replace(/\r\n/g, "\n"), document);
});

test("the private response import validates task id and version, private path, evidence and request link", () => {
  const response = {
    task_id: TASK.task_id,
    task_version: TASK.task_version,
    path: ".local/staging/usd-25f-source-check/response.json",
    completed: true,
    request_sha256: REQUEST.request_sha256,
    evidence: [{ path: ".local/staging/usd-25f-source-check/vix-blocked.json", sha256: "f".repeat(64) }],
    negative_results: [{ check: "receipt_at_0500", result: "not_found", note: "no receipt exists" }],
  };
  const okRecord = importPrivateResponse({ response, task: TASK, request: REQUEST });
  assert.equal(okRecord.status, "RECORDED_PRIVATE");
  assert.equal(okRecord.applied_to_repo, false);
  assert.equal(okRecord.committed, false);
  assert.equal(okRecord.status_changed, false);
  assert.deepEqual(okRecord.codes, []);
  assert.equal(okRecord.negative_results.length, 1, "negative results are retained");
  assert.equal(okRecord.evidence_refs.length, 1);
  assert.ok(okRecord.checks.every((check) => check.result === "pass"));

  const wrongTask = importPrivateResponse({ response: { ...response, task_id: "other-task" }, task: TASK, request: REQUEST });
  assert.equal(wrongTask.status, "REFUSED");
  assert.ok(wrongTask.codes.includes("WRONG_TASK"));

  const wrongVersion = importPrivateResponse({ response: { ...response, task_version: 2 }, task: TASK, request: REQUEST });
  assert.equal(wrongVersion.status, "REFUSED");
  assert.ok(wrongVersion.codes.includes("WRONG_TASK_VERSION"));

  const copiedPrompt = importPrivateResponse({
    response: { ...response, completed: false, evidence: [], prompt_copied_only: true },
    task: TASK,
    request: REQUEST,
  });
  assert.equal(copiedPrompt.status, "REFUSED");
  assert.ok(copiedPrompt.codes.includes("PROMPT_COPY_IS_NOT_WORK"));

  const notPrivate = importPrivateResponse({ response: { ...response, path: "docs/answers/response.json" }, task: TASK, request: REQUEST });
  assert.equal(notPrivate.status, "REFUSED");
  assert.ok(notPrivate.codes.includes("NOT_PRIVATE"));

  const stale = importPrivateResponse({ response: { ...response, request_sha256: "0".repeat(64) }, task: TASK, request: REQUEST });
  assert.equal(stale.status, "REFUSED");
  assert.ok(stale.codes.includes("LINKED_REQUEST_STALE"));

  const missingLink = importPrivateResponse({ response: { ...response, request_sha256: null }, task: TASK, request: REQUEST });
  assert.ok(missingLink.codes.includes("LINKED_REQUEST_MISSING"));

  const unhashed = importPrivateResponse({
    response: { ...response, evidence: [{ path: ".local/staging/usd-25f-source-check/vix-blocked.json", sha256: "not-a-digest" }] },
    task: TASK,
    request: REQUEST,
  });
  assert.equal(unhashed.status, "REFUSED");
  assert.ok(unhashed.codes.includes("EVIDENCE_UNHASHED"));
});


test("the rendered prompt text and the private import path are checked separately from the builders", () => {
  // The prompt renderer is a pure function of the brief: no builder or filesystem involved.
  const rendered = renderSourceBrief(TASK);
  assert.equal(rendered, TASK.rendered);
  assert.match(rendered, /usd-25f-source-check-001 v1/);
  assert.match(rendered, /2024-12-02 to 2026-11-30/);
  assert.match(rendered, /\(521 sessions\)/);
  assert.match(rendered, /05:00 Europe\/London/);
  assert.match(rendered, /input-status-v1 records 486 of 521 sessions eligible for vix/);
  assert.match(rendered, /per-date list of the 35 blocked sessions/);
  assert.match(rendered, /Status: \*\*UNSENT\*\*/);
  assert.match(rendered, /Copying this brief is not completing the work/);

  // The private-path predicate is checked on its own, including the two authorised private roots.
  assert.equal(isPrivatePath(".local/staging/usd-25f/response.json"), true);
  assert.equal(isPrivatePath("tmp/usd-25f/response.json"), true);
  assert.equal(isPrivatePath("D:/trading-agent-data-gatherer/.local/staging/x.json"), true);
  assert.equal(isPrivatePath("D:/trading-agent-data-gatherer/tmp/x.json"), true);
  assert.equal(isPrivatePath("docs/answers/response.json"), false);
  assert.equal(isPrivatePath("data/usd-layer1-inputs/response.json"), false);
  assert.equal(isPrivatePath("config/response.json"), false);
  assert.equal(isPrivatePath(""), false);

  // The research brief carries the exact task identity, previous attempts and expected evidence.
  const document = buildDocument();
  assert.match(document, /usd-25f-research-adjudication-001 v1/);
  assert.match(document, /Research owner \/ Astra with coordinator/);
  assert.match(document, /2026-11-04 final adjudication registered 25 factor adjudications/);
  assert.match(document, /for each of the ten unmapped factors, the exact final adjudication passage/);
  assert.match(document, new RegExp(REQUEST.request_sha256));
});
