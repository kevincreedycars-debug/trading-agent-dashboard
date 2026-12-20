#!/usr/bin/env node
"use strict";

/**
 * Build the copy-ready UNSENT briefs for the three follow-up workstreams from the committed request.
 *
 *   node scripts/build_usd_25f_briefs.js           write docs/orchestration/UNSENT_BRIEFS_20261220.md
 *   node scripts/build_usd_25f_briefs.js --check    fail if the document differs from a fresh build
 *
 * The briefs stay UNSENT: no worker register row or active assignment matches these tasks, and the file mailbox is
 * a submission and reply mechanism that does not start a worker. This script writes one markdown document; it
 * creates no assignment file, edits no register and sends nothing.
 */

const fs = require("node:fs");
const path = require("node:path");

const { REQUEST_PATH, V8_SUMMARY_PATH } = require("../lib/layer1_backtesting/usd_25f_request");
const { buildSourceBrief, validateBrief } = require("../lib/layer1_backtesting/usd_25f_briefs");

const ROOT = path.join(__dirname, "..");
const OUT_PATH = "docs/orchestration/UNSENT_BRIEFS_20261220.md";
const OWNERSHIP_PATH = "data/usd-layer1-inputs/usd-25f-ownership-reconciliation-20261220.json";

const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

function gathererBrief(request, v8) {
  const inputs = request.observations.filter((observation) => observation.kind === "data_feed");
  const workItems = inputs.map((observation) => ({
    work_item_id: `work:${observation.id}`,
    observation_id: observation.id,
    state: observation.v8_missing_sessions > 0 ? "missing" : "unverified",
    reason:
      observation.v8_missing_sessions > 0
        ? `v8 missing ${observation.v8_missing_sessions} of ${request.dates.sessions.count} sessions for ${observation.label}`
        : `v8 carries ${observation.label} but permission/clock evidence is unverified`,
    blocks_factors: observation.required_by_factors,
  }));
  const unmapped = request.factors.filter((factor) => factor.unmapped);
  workItems.push({
    work_item_id: "work:unmapped_requirements",
    observation_id: "req:unmapped",
    state: "unverified",
    reason: `${unmapped.length} unmapped factors have ${request.observations.filter((o) => o.kind === "data_feed_requirement").length} unresolved required-input observations`,
    blocks_factors: unmapped.map((factor) => factor.factor_id),
  });
  return buildSourceBrief({
    task_id: "usd-25f-gatherer-dryrun-001",
    task_version: 1,
    title: "USD 25-factor Data Gatherer dry-run list",
    owner: "Data Gatherer (data collection lane)",
    gap_ids: ["G5", "G6", "G7", "G11", "G14"],
    request,
    work_items: workItems,
    source: "read-only inspection of private holdings, Supabase records, n8n triggers, access references, D1/D4 receipts and v8 evidence",
    previous_attempts: [
      `v8 private delivery: ${v8.dataset.bundles_present} of ${v8.dataset.bundles_expected} bundles present, calendar absent, readback ${v8.dataset.readback_result}`,
      `v8 scoring inputs: ${v8.coverage.sessions_with_every_scoring_input} of ${v8.window.sessions} sessions complete, ${v8.coverage.sessions_with_some_inputs_missing} short`,
      "D1 calendar archive inventory is schedule evidence only; no calendar row is staged and the absent bundle reported sha256_matches:true vacuously",
      "D4 ACM receipt proves a ten-observation sample check only",
      "the earlier eight-series gap counts are historical and must not be the starting point",
    ],
    expected_evidence: [
      "a per-observation list separating reusable, missing, unverified and already-claimed work against this request fingerprint, with existing gap ids",
      "QQQ/NAS100 conflict resolved from original capture, source identifier, hashes, transformation and the actual reader path, with the disputed input quarantined",
      "inaccessible separated from absent, with existing accounts and free alternatives checked before any account or spending request",
      "exact dates and counts for missing/stale evidence; closures, stale observations and missing evidence treated individually",
    ],
  });
}

function v2Brief(request) {
  return buildSourceBrief({
    task_id: "usd-25f-v2-gate-001",
    task_version: 1,
    title: "USD 25-factor V2 owner: timing fixtures and private receipt path",
    owner: "V2 owner",
    gap_ids: ["G2", "G16", "G19"],
    request,
    work_items: [
      {
        work_item_id: "work:g2-qqq",
        observation_id: "input:qqq",
        state: "unverified",
        reason: "qqq proxy is unapproved (approved:false, amendment:null) and must not vote; quarantine until established",
        blocks_factors: ["F10", "F15"],
      },
      {
        work_item_id: "work:g11-calendar",
        observation_id: "input:calendar",
        state: "missing",
        reason: "calendar bundle is absent from v8 and a vacuous digest match must not be reported",
        blocks_factors: ["F23", "F24"],
      },
      {
        work_item_id: "work:g19-receipt",
        observation_id: "receipt:private",
        state: "unverified",
        reason: "private receipt must link request, dataset and reader and stay distinct from real delivery and public publication",
        blocks_factors: [],
      },
    ],
    source: "lib/layer1_backtesting/usd_25f_evidence_gate.js already provides the isolated interface and five tests; no approved reader exists",
    previous_attempts: [
      "v8 H1 research replay let the unapproved qqq proxy vote; no H1 rerun or recomputed calls are authorised here",
      "gate interface tested in isolation: unapproved proxy, provenance conflict, absent bundle, late observation and changed bytes each rejected",
      "scripts/publish_engine_run.js refuses every non-synthetic or fixture-external dataset; the public synthetic-only restriction is intact",
      "no approved reader exists; the interface reports NO_APPROVED_READER and accepts no field",
    ],
    expected_evidence: [
      "named private timing fixtures for late revision, unclosed bar, unapproved proxy, missing forecast and unchanged release versus venue closure versus verified-empty calendar, including London DST transitions",
      "a private receipt linked to exact request id/version/fingerprint, dataset version/set digest and reader id/version, with accepted and rejected field codes",
      "test receipts kept distinct from real delivery and public publication proved still blocked",
      "remaining source and delivery blockers recorded under G2, G16, G19 without relabelling, substitution or proxy approval",
    ],
  });
}

function dashboardBrief(request) {
  return buildSourceBrief({
    task_id: "usd-25f-status-consistency-001",
    task_version: 1,
    title: "USD 25-factor dashboard and gatherer status consistency",
    owner: "Dashboard owner with Data Gatherer (G3 republish)",
    gap_ids: ["G3", "G4", "G17", "G18"],
    request,
    work_items: [
      {
        work_item_id: "work:g3-republish",
        observation_id: "status:v8",
        state: "unverified",
        reason: "published status must be republished from v8 with a byte-reproducible rebuild without calling v8 current 25-factor readiness",
        blocks_factors: [],
      },
      {
        work_item_id: "work:g4-drift",
        observation_id: "status:projection",
        state: "unverified",
        reason: "dashboard and gatherer status must be generated from one evidence source and tested for drift",
        blocks_factors: [],
      },
      {
        work_item_id: "work:g17-inventory",
        observation_id: "ui:inventory",
        state: "missing",
        reason: "global inventory, next-actions default, owner filter and register regenerated from records",
        blocks_factors: [],
      },
      {
        work_item_id: "work:g18-import",
        observation_id: "response:import",
        state: "unverified",
        reason: "authenticated answer import must validate task id and version and retain negative results",
        blocks_factors: [],
      },
    ],
    source: "gatherer_status.js evidence_scopes, data_sources.js proxy measurement and usd_25f_briefs.js private response import were added this pass",
    previous_attempts: [
      "two status test failures were fixed at source: the panel was rebuilt so the gold proxy is published beside the LBMA row and the status copies the same progress block",
      "the six-session v3 header no longer carries 514 gold observations as coverage; the historical nine-input measurement is labelled as its own scope",
      "offline brief builder and private response-import validator were added with task-id, task-version, private-path and prompt-copy refusals",
    ],
    expected_evidence: [
      "gatherer_status and gatherer_integration_reconciliation tests pass with the drift checks intact",
      "status and feed republished from v8 from one evidence source, with stored historical evidence, current requested coverage and last version read kept apart",
      "dashboard global inventory, next-actions default, owner filter and regenerated register tests",
      "a source-specific prompt test carrying exact dates, previous attempts and expected evidence, and a private response import that refuses a copied prompt or wrong task/version",
    ],
  });
}

function researchBrief(request) {
  const unmapped = request.factors.filter((factor) => factor.unmapped);
  const internal = unmapped.filter((factor) => ["F9", "F17"].includes(factor.factor_id));
  const sourceMissing = unmapped.filter((factor) => ["F7", "F16", "F22", "F25"].includes(factor.factor_id));
  const mixed = unmapped.filter((factor) => ["F8", "F12", "F13", "F21"].includes(factor.factor_id));
  return buildSourceBrief({
    task_id: "usd-25f-research-adjudication-001",
    task_version: 1,
    title: "USD 25-factor research owner: trace the ten unmapped factors to adjudication",
    owner: "Research owner / Astra with coordinator",
    gap_ids: ["G8", "G9"],
    request,
    work_items: [
      {
        work_item_id: "work:g8-unmapped",
        observation_id: "req:unmapped",
        state: "unverified",
        reason: `${unmapped.length} unmapped factors and ${request.observations.filter((o) => o.kind === "data_feed_requirement").length} outstanding required-input observations must be traced to the final adjudication; none has an approved model binding`,
        blocks_factors: unmapped.map((factor) => factor.factor_id),
      },
      {
        work_item_id: "work:g8-internal-rules",
        observation_id: "adjudication:internal_rules",
        state: "unverified",
        reason: `internal or model-bound rules rather than missing feeds: ${internal.concat(mixed).map((factor) => factor.factor_id).join(", ")}`,
        blocks_factors: internal.concat(mixed).map((factor) => factor.factor_id),
      },
      {
        work_item_id: "work:g8-missing-sources",
        observation_id: "adjudication:missing_sources",
        state: "missing",
        reason: `missing source data: ${sourceMissing.map((factor) => factor.factor_id).join(", ")}; consensus, first print, positioning and licensed credit terms remain absent or unpermitted`,
        blocks_factors: sourceMissing.map((factor) => factor.factor_id),
      },
      {
        work_item_id: "work:g9-f21",
        observation_id: "decision:f21-role-vintage",
        state: "unverified",
        reason:
          "F21 role and historical vintage: the 2026-11-04 adjudication excludes the curve while CH-F21 accepts slope plus an optional term-premium model with the vintage unresolved; D4 proved a ten-observation identity read only",
        blocks_factors: ["F21"],
      },
    ],
    source:
      "backtester/lib/usd_layer1_backtester/adjudication_review.js (joined to the 2026-11-04 final adjudication), 04_RESOLUTION_LOG.md, 09_COLLECTION_EXPANSION_DECISIONS.md, 28_SELECTED_MODEL_RUN_AND_RULE_GAPS_20261210.md, 34_EXACT_REMAINING_REQUIREMENTS_FOR_ASTRA_AND_DATA_GATHERER_20261215.md, config/usd_l1_factor_rulebook_v1.json and the v2 draft",
    previous_attempts: [
      "the 2026-11-04 final adjudication registered 25 factor adjudications; the review module now joins each verdict, candidate, treatment and gap to the manifest hash",
      "rulebook v1 is FROZEN_EXPERIMENTAL and the v2 book is DRAFT_UNAPPROVED_NOT_FROZEN with engine_consumable false; neither is an approved rule",
      "D4 ACM ten-observation receipt (2026-12-20) proved identity only for ten dates and stored no premium as a factor input",
      "the earlier eight-series gap counts are historical and are not the starting point for the ten unmapped factors",
    ],
    expected_evidence: [
      "for each of the ten unmapped factors, the exact final adjudication passage, requirement resolution and rulebook row, with file and line or section",
      "an exact approved mapping where the decisions support one, and an explicit none-approved state where they do not",
      "a separation of internal rules from missing source data, including the F12 instrument conflict and the F22 presence-versus-permission conflict",
      "the remaining ambiguity and the smallest decision required for each factor, including F21's role and historical version",
      "no PA-1 signature, no rulebook promotion and no change to model approval or to the inventory comparison",
    ],
  });
}

function buildDocument() {
  const request = readJson(REQUEST_PATH);
  const v8 = readJson(V8_SUMMARY_PATH);
  const ownership = readJson(OWNERSHIP_PATH);
  const briefs = [gathererBrief(request, v8), v2Brief(request), dashboardBrief(request), researchBrief(request)];
  for (const brief of briefs) {
    const validation = validateBrief(brief);
    if (!validation.ok) throw new Error(`brief ${brief.task_id} is invalid: ${validation.problems.join("; ")}`);
  }
  const lines = [
    "# USD 25-factor follow-up briefs - UNSENT",
    "",
    "Prepared 2026-12-20 from the current request. **All four briefs are UNSENT.**",
    "",
    `No authorised dispatch channel exists for these tasks: \`docs/orchestration/projects.json\` registers ` +
      `${ownership.registered_workers.length} workers, all accepted/integrated, with no row or active assignment for ` +
      "this work; the file mailbox is a submission and reply mechanism and does not start a worker. " +
      `${ownership.unregistered_worker_branches.length} worker branches exist without a register row. No worker was ` +
      "created, no assignment file was overwritten and no permission was granted to edit a model, dashboard, " +
      "workflow or store.",
    "",
    `Request: \`${request.request_id}\` v${request.version}, fingerprint \`${request.request_sha256}\`.`,
    "",
    "---",
    "",
  ];
  for (const brief of briefs) {
    lines.push(brief.rendered);
    lines.push("---");
    lines.push("");
  }
  return lines.join("\n");
}

function main(argv) {
  const check = argv.includes("--check");
  const document = buildDocument();
  const target = path.join(ROOT, OUT_PATH);
  if (check) {
    const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== document) {
      process.stderr.write(`drift ${OUT_PATH}; rerun node scripts/build_usd_25f_briefs.js\n`);
      return 1;
    }
    process.stdout.write(`unchanged ${OUT_PATH}\n`);
    return 0;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, document, "utf8");
  process.stdout.write(`wrote ${OUT_PATH} (4 briefs, all UNSENT)\n`);
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { buildDocument, OUT_PATH };
