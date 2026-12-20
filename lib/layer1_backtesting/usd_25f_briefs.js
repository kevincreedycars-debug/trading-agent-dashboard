/**
 * Offline source-specific briefs and the private response import for the USD 25-factor work.
 *
 * A brief is generated from the current request and a list of work items: it carries exact dates, previous
 * attempts, expected evidence, the request fingerprint and an explicit UNSENT state. Copying a prompt never
 * completes work; a response is imported only when it names the task id, the task version, the exact request
 * fingerprint and a private path, and when it carries hashed evidence. Negative results are retained rather than
 * discarded, and the import record is private and never applied to a committed file, dataset, workflow or model.
 *
 * Research only. Pure functions; nothing here writes a file or starts a worker.
 */
"use strict";

const BRIEF_SCHEMA = "usd-l1-25f-unsent-brief-v1";
const RESPONSE_IMPORT_SCHEMA = "usd-l1-25f-private-response-import-v1";

function slug(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function exactDatesOf(request) {
  return {
    requested_start: request.dates.requested.start,
    requested_end: request.dates.requested.end,
    first_session: request.dates.sessions.first,
    last_session: request.dates.sessions.last,
    sessions: request.dates.sessions.count,
    cutoff_local: request.dates.decision.local,
    cutoff_zone: request.dates.decision.zone,
    endpoint_rule: request.dates.decision.endpoint_rule,
  };
}

/**
 * Build one source-specific, copy-ready brief. The caller passes the previous attempts and the expected evidence
 * it actually knows; this function does not invent either.
 */
function buildSourceBrief({
  task_id,
  task_version = 1,
  title,
  owner,
  gap_ids,
  request,
  work_items = [],
  previous_attempts = [],
  expected_evidence = [],
  boundaries = [],
  source = null,
}) {
  const brief = {
    schema_version: BRIEF_SCHEMA,
    task_id: task_id || `usd-25f-${slug(title || "task")}-v${task_version}`,
    task_version,
    title,
    owner,
    gap_ids: gap_ids || [],
    source: source || null,
    dispatch_state: "UNSENT",
    dispatch_note:
      "no authorised dispatch channel exists for this task: no worker register row or active assignment matches it, " +
      "and the file mailbox is a submission and reply mechanism that does not start a worker",
    request: {
      request_id: request.request_id,
      version: request.version,
      content_sha256: request.request_sha256,
    },
    dates: exactDatesOf(request),
    request_status: request.status,
    work_items,
    previous_attempts,
    expected_evidence,
    boundaries: [
      "no download, purchase, account or subscription",
      "no model, dashboard, workflow, store, dataset or seal edit",
      "no relabelling, substitution or proxy approval",
      "no H1 rerun, score, directional call or trading action",
      ...boundaries,
    ],
    prompt_copied_is_not_completion: true,
    reporting: {
      response_task_id: task_id || `usd-25f-${slug(title || "task")}-v${task_version}`,
      response_task_version: task_version,
      response_request_sha256: request.request_sha256,
      private_response_location: "your gitignored tmp/ or .local/staging directory, never a committed file",
    },
  };
  brief.rendered = renderSourceBrief(brief);
  return brief;
}

function renderSourceBrief(brief) {
  const lines = [];
  lines.push(`# ${brief.title} (${brief.task_id} v${brief.task_version})`);
  lines.push("");
  lines.push(`Status: **UNSENT** - ${brief.dispatch_note}.`);
  lines.push("");
  lines.push(`Owner proposed: ${brief.owner}. Gaps: ${brief.gap_ids.join(", ") || "none"}.`);
  lines.push("");
  lines.push("## Exact request");
  lines.push("");
  lines.push(
    `- Request: \`${brief.request.request_id}\` v${brief.request.version}, fingerprint \`${brief.request.content_sha256}\``
  );
  lines.push(
    `- Sessions: ${brief.dates.first_session} to ${brief.dates.last_session} (${brief.dates.sessions} sessions)`
  );
  lines.push(
    `- Decision cutoff: ${brief.dates.cutoff_local} ${brief.dates.cutoff_zone}; endpoint: ${brief.dates.endpoint_rule}`
  );
  lines.push("");
  lines.push("## Work items");
  lines.push("");
  if (!brief.work_items.length) lines.push("- none");
  for (const item of brief.work_items) {
    const factors = (item.blocks_factors || item.factors || []).join(", ");
    const reason = item.reason || item.what || "";
    lines.push(
      `- ${item.work_item_id || item.id || "work"} (${item.state || "open"}): ${reason}${factors ? ` - blocks ${factors}` : ""}`
    );
  }
  lines.push("");
  lines.push("## Previous attempts");
  lines.push("");
  for (const attempt of brief.previous_attempts) lines.push(`- ${attempt}`);
  lines.push("");
  lines.push("## Expected evidence");
  lines.push("");
  for (const evidence of brief.expected_evidence) lines.push(`- ${evidence}`);
  lines.push("");
  lines.push("## Boundaries");
  lines.push("");
  for (const boundary of brief.boundaries) lines.push(`- ${boundary}`);
  lines.push("");
  lines.push("## Reporting");
  lines.push("");
  lines.push("Copying this brief is not completing the work. File a private response carrying:");
  lines.push(
    `- task_id \`${brief.reporting.response_task_id}\` and task_version \`${brief.reporting.response_task_version}\``
  );
  lines.push(`- request_sha256 \`${brief.reporting.response_request_sha256}\``);
  lines.push("- evidence entries with a private path and a sha256 digest");
  lines.push("- any negative results, retained rather than discarded");
  lines.push(`- stored under ${brief.reporting.private_response_location}`);
  lines.push("");
  return lines.join("\n");
}

function validateBrief(brief) {
  const problems = [];
  const expect = (condition, message) => {
    if (!condition) problems.push(message);
  };
  expect(brief && brief.schema_version === BRIEF_SCHEMA, `schema_version is not ${BRIEF_SCHEMA}`);
  expect(Boolean(brief.task_id) && Number.isInteger(brief.task_version), "task id and integer version are required");
  expect(brief.dispatch_state === "UNSENT", "a brief must be UNSENT until an authorised channel exists");
  expect(brief.prompt_copied_is_not_completion === true, "a brief must state that copying it is not completion");
  expect(
    Boolean(brief.dates && brief.dates.first_session) && brief.dates.sessions === 521,
    "the brief dates are not the 521-session request"
  );
  expect((brief.previous_attempts || []).length > 0, "a source-specific brief needs at least one previous attempt");
  expect((brief.expected_evidence || []).length > 0, "a source-specific brief needs expected evidence");
  expect(/^[a-f0-9]{64}$/i.test(brief.request.content_sha256 || ""), "the brief carries no request fingerprint");
  return { ok: problems.length === 0, problems };
}

function isPrivatePath(relative) {
  const value = String(relative || "").replace(/\\/g, "/");
  if (!value) return false;
  if (value.startsWith("docs/") || value.startsWith("data/") || value.startsWith("config/")) return false;
  return (
    value.startsWith(".local/") ||
    value.startsWith("tmp/") ||
    value.startsWith("D:/trading-agent-data-gatherer/.local/") ||
    value.startsWith("D:/trading-agent-data-gatherer/tmp/")
  );
}

/**
 * Validate and record a private response. The record is private, never applied to the repository and never a
 * status change: a prompt copy, a missing task version or a stale request link is refused with a code.
 */
function importPrivateResponse({ response, task, request }) {
  const subject = response || {};
  const checks = [];
  const add = (check, pass, code, detail) => {
    checks.push({ check, result: pass ? "pass" : "fail", code: pass ? null : code, detail });
  };
  add(
    "task_id_matches",
    subject.task_id === task.task_id,
    "WRONG_TASK",
    `response task_id ${JSON.stringify(subject.task_id)} against ${task.task_id}`
  );
  add(
    "task_version_matches",
    subject.task_version === task.task_version,
    "WRONG_TASK_VERSION",
    `response task_version ${JSON.stringify(subject.task_version)} against ${task.task_version}`
  );
  add(
    "response_is_private",
    isPrivatePath(subject.path),
    "NOT_PRIVATE",
    `response path ${JSON.stringify(subject.path)} must be under a private tmp/ or .local/ directory`
  );
  const hasEvidence = Array.isArray(subject.evidence) && subject.evidence.length > 0;
  const copiesPromptOnly = subject.prompt_copied_only === true || subject.completed !== true;
  add(
    "work_was_done_not_only_copied",
    hasEvidence && !copiesPromptOnly,
    "PROMPT_COPY_IS_NOT_WORK",
    "the response must be completed and carry at least one evidence entry; copying the prompt is not work"
  );
  add(
    "linked_request_matches",
    Boolean(subject.request_sha256) && subject.request_sha256 === request.request_sha256,
    subject.request_sha256 ? "LINKED_REQUEST_STALE" : "LINKED_REQUEST_MISSING",
    `response request_sha256 ${JSON.stringify(subject.request_sha256)} against ${request.request_sha256}`
  );
  const evidenceHashed = hasEvidence
    ? subject.evidence.every((entry) => entry && entry.path && /^[a-f0-9]{64}$/i.test(String(entry.sha256 || "")))
    : false;
  add(
    "evidence_carries_private_paths_and_digests",
    evidenceHashed,
    "EVIDENCE_UNHASHED",
    "every evidence entry needs a path and a 64-character sha256"
  );
  const codes = checks.filter((check) => check.result === "fail").map((check) => check.code);
  const ok = codes.length === 0;
  return {
    schema_version: RESPONSE_IMPORT_SCHEMA,
    status: ok ? "RECORDED_PRIVATE" : "REFUSED",
    applied_to_repo: false,
    committed: false,
    status_changed: false,
    task_id: task.task_id,
    task_version: task.task_version,
    request_sha256: request.request_sha256,
    response_path: subject.path || null,
    checks,
    codes,
    evidence_refs: Array.isArray(subject.evidence) ? subject.evidence : [],
    negative_results: Array.isArray(subject.negative_results) ? subject.negative_results : [],
    note:
      "private record only: nothing is written to a committed file, a dataset, a workflow or a model; negative " +
      "results are retained and no readiness or status moves",
  };
}

module.exports = {
  BRIEF_SCHEMA,
  RESPONSE_IMPORT_SCHEMA,
  exactDatesOf,
  buildSourceBrief,
  renderSourceBrief,
  validateBrief,
  isPrivatePath,
  importPrivateResponse,
};
