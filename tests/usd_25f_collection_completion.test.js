"use strict";

/**
 * The final 25-factor requirements, the role reconciliation, the collection authorisation that separates
 * verification and collection from model approval, the calendar schedule-currency rule and the consolidated
 * dispatch. Nothing approves a rule, signs a PA-1 or starts a worker.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const finalRequirements = require("../scripts/build_usd_25f_final_requirements");
const collectionDispatch = require("../scripts/build_usd_25f_collection_dispatch");
const { DOC } = require("../lib/layer1_backtesting/usd_25f_final_requirements");
const { CALENDAR_CURRENCY_RULE, evaluateSession, evaluateFamily, contractAmendment } = require("../lib/layer1_backtesting/usd_25f_calendar_currency_rule");

const ROOT = path.join(__dirname, "..");
const readText = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf8");
const readJson = (relative) => JSON.parse(readText(relative).replace(/^\uFEFF/, ""));
const lineAt = (relative, line) => readText(relative).split(/\r?\n/)[line - 1];
const sha256 = (text) => crypto.createHash("sha256").update(text).digest("hex");

const REQUIRED_SHA = "f99fb94340b1d37a3c435df38ba1d45ff7df699399a89df0d58660549b1db347";

test("the six role disagreements are resolved against the original research registration, and every other role agrees", () => {
  const record = finalRequirements.buildDocument();
  const catalog = readJson(DOC.catalog);

  assert.equal(record.schema_version, "usd-l1-25f-final-requirements-v1");
  assert.equal(record.research_only, true);
  assert.equal(record.authority, "requirements_finalised_no_rule_approved_no_pa1_signed");
  assert.equal(record.approved_model_mappings, 0);
  assert.equal(record.counts.factors, 25);
  assert.equal(record.counts.role_agreed, 19);
  assert.equal(record.counts.role_resolved_from_research, 6);

  const resolved = Object.fromEntries(record.role_reconciliation.resolved.map((row) => [row.factor_id, row]));
  assert.deepEqual(Object.keys(resolved), ["F3", "F8", "F12", "F13", "F23", "F24"]);
  assert.equal(resolved.F3.research_library_role, "direction");
  assert.equal(resolved.F3.adjudication_role, "direction");
  assert.equal(resolved.F3.request_role, "counted_elsewhere");
  assert.equal(resolved.F3.reconciled_role, "direction_counted_once");
  assert.equal(resolved.F8.reconciled_role, "direction_archive_staged");
  assert.equal(resolved.F12.reconciled_role, "direction_instrument_missing");
  assert.equal(resolved.F13.research_library_role, "abstention gate");
  assert.equal(resolved.F13.reconciled_role, "inactive_diagnostic_only");
  assert.equal(resolved.F23.research_library_role, "quality gate");
  assert.equal(resolved.F23.reconciled_role, "calendar_context");
  assert.equal(resolved.F24.research_library_role, "regime");
  assert.equal(resolved.F24.reconciled_role, "calendar_context");
  assert.match(resolved.F12.resolution, /EUR\/USD-only range would be a different instrument/);
  assert.match(resolved.F13.resolution, /not evidence of superior no-call decisions/);

  for (const entry of record.role_reconciliation.resolved) {
    const library = entry.evidence.research_library;
    const pointer = /^factor_chains\[(\d+)\]\.factor_role$/.exec(library.source.pointer);
    assert.ok(pointer, `${entry.factor_id} points at a factor_chains role`);
    assert.equal(catalog.factor_chains[Number(pointer[1])].factor_role, library.role);
    assert.equal(lineAt(library.prompt.path, library.prompt.line).trim(), library.prompt.text);
    assert.ok(library.prompt.text.includes(`Role: ${library.role}`), `${entry.factor_id} prompt line carries its role`);
    assert.equal(lineAt(entry.evidence.adjudication.path, entry.evidence.adjudication.line).trim(), entry.evidence.adjudication.passage.trim());
    assert.equal(lineAt(DOC.resolution, entry.evidence.requirement_row.line).trim(), entry.evidence.requirement_row.passage);
  }
});

test("all 25 final requirements are stated, shared inputs are collected once and research exclusions are preserved", () => {
  const record = finalRequirements.buildDocument();
  const request = readJson(DOC.request);
  const byId = Object.fromEntries(record.factors.map((row) => [row.factor_id, row]));

  assert.deepEqual(Object.keys(byId), request.factors.map((row) => row.factor_id));
  assert.equal(record.counts.requirement_states.REQUIRED, 7);
  assert.equal(record.counts.requirement_states.REQUIRED_SOURCE_OWNER_DECISION, 7);
  assert.equal(record.counts.requirement_states.REQUIRED_CONTEXT, 2);
  assert.equal(record.counts.requirement_states.NO_SEPARATE_OBSERVATION, 5);
  assert.equal(record.counts.requirement_states.INACTIVE, 1);
  assert.equal(record.counts.requirement_states.NO_FEED_MODEL_RULE, 1);
  assert.equal(record.counts.requirement_states.EXCLUDED, 2);
  assert.equal(record.counts.collection_permitted_factors, 10);
  assert.equal(record.counts.observations, 80);
  assert.equal(record.counts.observations_shared, 10);

  for (const row of record.factors) {
    assert.equal(row.approved, false);
    assert.equal(row.factor_ready, false);
    assert.ok(row.requirement.next_action.length > 20, `${row.factor_id} names its next action`);
  }

  assert.equal(byId.F21.requirement.state, "EXCLUDED");
  assert.equal(byId.F22.requirement.state, "EXCLUDED");
  assert.equal(byId.F21.requirement.collection_permitted, false);
  for (const id of ["F9", "F14", "F15", "F18", "F20"]) assert.equal(byId[id].requirement.state, "NO_SEPARATE_OBSERVATION");
  assert.equal(byId.F13.requirement.state, "INACTIVE");
  assert.equal(byId.F17.requirement.state, "NO_FEED_MODEL_RULE");
  assert.equal(byId.F23.requirement.state, "REQUIRED_CONTEXT");
  assert.equal(byId.F23.requirement.collection_permitted, true);
  assert.equal(byId.F10.requirement.collection_permitted, false, "input:qqq stays quarantined");
  assert.equal(byId.F7.requirement.collection_permitted, false);

  const spread = record.observations.find((obs) => obs.id === "input:spread");
  assert.deepEqual(spread.required_by_factors, ["F3", "F19"]);
  assert.equal(spread.shared, true);
  assert.equal(record.observations.filter((obs) => obs.id === "input:spread").length, 1, "a shared input is one observation");
  assert.equal(record.observations.filter((obs) => obs.shared).length, 10);
  assert.equal(record.observations.filter((obs) => obs.collection_permitted).length, record.counts.observations_collection_permitted);

  const difficult = record.not_excluded_for_difficulty.map((row) => row.factor_id);
  assert.deepEqual(difficult, ["F6", "F7", "F10", "F11", "F12", "F16", "F25"]);
  assert.ok(record.exclusions_preserved.every((row) => row.why.length > 20));
  assert.equal(record.request.request_sha256, "4e2239783e8f0ca187d138a1d8440ff802b80fec1ba0538f10934345046c3f9f");
  assert.equal(record.request.status, "PENDING_MODEL_APPROVAL");
  assert.equal(record.request.changed, false);
  for (const [file, sha] of Object.entries(record.source_hashes)) assert.match(sha, /^[a-f0-9]{64}$/, file);
});

test("the collection authorisation separates verification and collection from model approval and binds the requirements record", () => {
  const requirementsText = JSON.stringify(finalRequirements.buildDocument(), null, 2) + "\n";
  const authorisation = finalRequirements.buildAuthorisation();
  const request = readJson(DOC.request);

  assert.equal(authorisation.schema_version, "usd-l1-25f-collection-authorisation-v1");
  assert.equal(authorisation.instruction.attribution, "OWNER_INSTRUCTION");
  assert.equal(authorisation.instruction.recorded_at, "2026-12-21");
  assert.equal(
    authorisation.instruction.text,
    "Separate source verification and collection from model approval. Pending model approval must not block independent, permitted data gathering."
  );
  assert.equal(authorisation.binding.requirements_sha256, sha256(requirementsText));
  assert.equal(authorisation.binding.requirements_sha256, REQUIRED_SHA);
  assert.equal(authorisation.binding.request_sha256, request.request_sha256);
  assert.equal(authorisation.binding.request_status_stays, "PENDING_MODEL_APPROVAL");
  assert.equal(authorisation.grants.source_verification_authorised.authorised, true);
  assert.equal(authorisation.grants.collection_authorised.authorised, true);
  assert.ok(authorisation.conditions.some((line) => /existing access only/.test(line)));
  assert.ok(authorisation.conditions.some((line) => /no proxy is substituted/.test(line)));
  assert.ok(authorisation.does_not_authorise.some((line) => /signing PA-1/.test(line)));
  assert.ok(authorisation.does_not_authorise.some((line) => /F21 or F22/.test(line)));
  assert.ok(authorisation.does_not_authorise.some((line) => /buying a consensus archive/.test(line)));
});

const FAMILY_BASE = {
  digest_verified: true,
  archive_digest: "DFQUUC5SAF7YIUSLVATCQ2OPR2C523SK",
  visible_text_length: 7575,
  state: "verified_no_releases",
  reason: "NO_RELEASE_STATED_IN_COVERED_SCHEDULE",
};

const validSession = () => ({
  date: "2024-12-02",
  cutoff_at_utc: "2024-12-02T05:00:00.000Z",
  families: [
    { ...FAMILY_BASE, family: "bls_cpi", captured_at_utc: "2024-11-29T15:47:32Z", coverage: { stated_first_release: "2024-11-13", stated_last_release: "2025-12-10" } },
    { ...FAMILY_BASE, family: "bls_employment_situation", captured_at_utc: "2024-11-30T05:01:38Z", coverage: { stated_first_release: "2024-11-01", stated_last_release: "2025-12-05" } },
    { ...FAMILY_BASE, family: "bea_schedule", captured_at_utc: "2024-12-01T18:40:12Z", coverage: { year_header: 2024, stated_first_release: "2024-12-04", stated_last_release: "2024-12-27" }, page_stated_last_modified: { bea_page_last_modified_printed: "11/30/24" } },
    { ...FAMILY_BASE, family: "fed_fomc_calendar", captured_at_utc: "2024-12-02T03:01:19Z", coverage: { years_listed: [2024, 2025, 2026], year_section_present: true }, page_stated_last_modified: { fed_last_update_printed: "November 26, 2024" } },
  ],
});

test("CAL-RULE-2 admits a proven pre-cutoff schedule version and rejects every unproven one", () => {
  assert.equal(CALENDAR_CURRENCY_RULE.id, "CAL-RULE-2");
  assert.equal(CALENDAR_CURRENCY_RULE.clauses.length, 6);
  assert.deepEqual(CALENDAR_CURRENCY_RULE.clauses.map((clause) => clause.code), [
    "CAPTURE_NOT_BEFORE_CUTOFF",
    "DIGEST_UNVERIFIED",
    "EMPTY_OR_UNREADABLE_PAGE",
    "STATED_SCHEDULE_DOES_NOT_COVER_SESSION",
    "PUBLICATION_BOUND_MISSING",
    "RESCHEDULE_NOT_RECORDED",
  ]);
  assert.equal(CALENDAR_CURRENCY_RULE.replaces.previous_value, 24);
  const amendment = contractAmendment();
  assert.equal(amendment.file, "backtester/packages/USD-L1-25F-H1-v0.1.0/inputs.json");
  assert.equal(amendment.field, "calendar.max_age_hours");
  assert.equal(amendment.from.max_age_hours, 24);
  assert.equal(amendment.not_a_model_approval, true);

  const valid = evaluateSession(validSession());
  assert.equal(valid.state, "verified");
  assert.equal(valid.all_families_verified, true);
  const cpi = valid.families.find((row) => row.family === "bls_cpi");
  assert.equal(cpi.state, "valid");
  assert.ok(cpi.capture_age_hours_before_cutoff > 24, "a capture older than 24 h is admissible: the age bound is not the rule");
  assert.equal(cpi.publication_bound.kind, "archive_capture_instant_upper_bound", "BLS prints no last-modified date");
  const fed = valid.families.find((row) => row.family === "fed_fomc_calendar");
  assert.equal(fed.publication_bound.kind, "fed_last_update_printed");

  const patch = (index, change) => {
    const session = validSession();
    session.families[index] = { ...session.families[index], ...change };
    return evaluateSession(session);
  };
  const familyOf = (session, name) => session.families.find((row) => row.family === name);

  const late = patch(0, { captured_at_utc: "2024-12-02T05:00:00Z" });
  assert.equal(late.state, "unverified");
  assert.ok(familyOf(late, "bls_cpi").codes.includes("CAPTURE_NOT_BEFORE_CUTOFF"));

  const afterCutoff = patch(0, { captured_at_utc: "2024-12-02T09:00:00Z" });
  assert.ok(familyOf(afterCutoff, "bls_cpi").codes.includes("CAPTURE_NOT_BEFORE_CUTOFF"));

  const unverifiedDigest = patch(0, { digest_verified: false });
  assert.ok(familyOf(unverifiedDigest, "bls_cpi").codes.includes("DIGEST_UNVERIFIED"));

  const emptyPage = patch(0, { visible_text_length: 0 });
  assert.ok(familyOf(emptyPage, "bls_cpi").codes.includes("EMPTY_OR_UNREADABLE_PAGE"));

  const shortSchedule = patch(2, { coverage: { year_header: 2024, stated_last_release: "2024-11-27" } });
  assert.ok(familyOf(shortSchedule, "bea_schedule").codes.includes("STATED_SCHEDULE_DOES_NOT_COVER_SESSION"));

  const wrongYear = patch(2, { coverage: { year_header: 2023, stated_last_release: "2024-12-27" } });
  assert.ok(familyOf(wrongYear, "bea_schedule").codes.includes("PAGE_YEAR_HEADER_DOES_NOT_COVER_SESSION_YEAR"));

  const futureBound = patch(2, { page_stated_last_modified: { bea_page_last_modified_printed: "12/02/24" } });
  assert.ok(familyOf(futureBound, "bea_schedule").codes.includes("PUBLICATION_BOUND_AFTER_CAPTURE"));

  const rescheduled = patch(0, { reschedule: { detected: true, recorded: false } });
  assert.ok(familyOf(rescheduled, "bls_cpi").codes.includes("RESCHEDULE_NOT_RECORDED"));
  const recorded = patch(0, { reschedule: { detected: true, recorded: true } });
  assert.equal(recorded.state, "verified");

  const unverifiedFamily = patch(2, { state: "unverified", reason: "NO_RELEASE_TABLE", coverage: {} });
  assert.equal(unverifiedFamily.state, "unverified");
  assert.ok(familyOf(unverifiedFamily, "bea_schedule").codes.includes("NO_RELEASE_TABLE"));
  assert.equal(familyOf(unverifiedFamily, "bea_schedule").validator_code, "missing_value");

  const single = evaluateFamily(validSession().families[0], { date: "2024-12-02", cutoff_at_utc: "2024-12-02T05:00:00.000Z" });
  assert.equal(single.state, "valid");
});

test("the dispatch carries the Data Gatherer findings, the resolved calendar requirement and the seven lanes as tasks with named owners", () => {
  const record = collectionDispatch.buildDocument();
  const tasks = Object.fromEntries(record.tasks.map((task) => [task.task_id, task]));

  assert.equal(record.schema_version, "usd-l1-25f-collection-dispatch-v1");
  assert.equal(record.authority, "dispatch_record_no_rule_approved_no_pa1_signed");
  assert.equal(record.requirements.sha256, REQUIRED_SHA);
  assert.equal(record.counts.approved_model_mappings, 0);
  assert.equal(record.counts.pa1_signed, false);
  assert.equal(record.tasks.length, 8);
  assert.equal(record.counts.tasks_issued_to_data_gatherer, 3);
  assert.deepEqual(
    record.tasks.filter((task) => task.dispatch).map((task) => task.dispatch.section).sort(),
    ["A", "B", "C"]
  );

  assert.equal(tasks["DQ-01"].owner, "Strategy owner");
  assert.equal(tasks["DQ-02"].owner, "Data Gatherer");
  assert.equal(tasks["DQ-03"].owner, "Owner / Coordinator");
  assert.equal(tasks["DQ-03"].status, "pending_not_signed");
  assert.equal(tasks["DQ-04"].owner, "Data Gatherer");
  assert.equal(tasks["DQ-05"].owner, "Research owner / Astra");
  assert.equal(tasks["DQ-06"].owner, "Owner (consensus rights) / Research owner");
  assert.equal(tasks["DQ-06"].escalation, "payment_or_licence");
  assert.equal(tasks["DQ-07"].owner, "Data Gatherer");
  assert.equal(tasks["DQ-08"].owner, "V2 owner with the coordinator");
  assert.deepEqual(tasks["DQ-02"].factors, ["F1", "F2", "F3", "F4", "F5", "F7", "F18", "F19", "F21", "F25"]);
  for (const task of record.tasks) assert.ok(task.owner.length > 0 && task.work.length > 0, `${task.task_id} names an owner and work`);

  const findings = record.data_gatherer_findings;
  assert.match(findings.phase6_migration.finding, /applied through the existing Management API route/);
  assert.match(findings.phase6_migration.finding, /U12 is closed/);
  assert.equal(findings.phase6_migration.receipt.sha256, "be9a17f9bf4576a84f49aa0c4012fc35042300c116a914ea27bd00d6780fe16e");
  assert.equal(findings.phase5_dgs2_gap_workflow.workflow_id, "PEaFrqJuUZBxpTYE");
  assert.match(findings.phase5_dgs2_gap_workflow.finding, /gap missing 0/);
  assert.match(findings.phase6_supabase_holdings.finding, /33 of those 35 sessions/);
  assert.match(findings.phase6_supabase_holdings.finding, /nothing it holds helps vix/);
  assert.match(findings.phase6_calendar_candidate.finding, /474 of 521 records/);
  assert.match(findings.phase6_rapidapi.finding, /no schedule-vintage field/);
  assert.equal(findings.phase6_rapidapi.limitations.length, 4);
  assert.equal(record.counts.data_gatherer_findings_incorporated, 6);

  const resolution = record.calendar_requirement_resolution;
  assert.equal(resolution.defect.value, 24);
  assert.equal(resolution.defect.blocked_code, "rule_defect_freshness");
  assert.equal(resolution.historical_evidence.sessions, 521);
  assert.equal(resolution.historical_evidence.sessions_all_four_families_verified, 474);
  assert.equal(resolution.historical_evidence.under_the_contract_24h_bound.sessions_eligible, 8);
  assert.equal(resolution.historical_evidence.under_the_contract_24h_bound.sessions_stale_or_unproven, 466);
  assert.equal(resolution.resolved_requirement.id, "CAL-RULE-2");
  assert.equal(resolution.resolved_requirement.implementation.path, "lib/layer1_backtesting/usd_25f_calendar_currency_rule.js");
  assert.equal(resolution.resolved_requirement.outcome_on_the_d1_rows.sessions_verified, 472);
  assert.equal(resolution.resolved_requirement.outcome_on_the_d1_rows.sessions_unknown, 49);
  assert.deepEqual(resolution.resolved_requirement.outcome_on_the_d1_rows.sessions_downgraded_from_d1, ["2024-12-30", "2024-12-31"]);
  assert.equal(resolution.resolved_requirement.required_contract_change.applied, false);
  assert.equal(record.counts.calendar_sessions_verified_under_cal_rule_2, 472);
  assert.equal(record.counts.calendar_sessions_unknown_under_cal_rule_2, 49);
});

test("the assignment is published in the coordination register and the consolidated Data Gatherer prompt is exact", () => {
  const record = collectionDispatch.buildDocument();
  const receipt = readJson("docs/orchestration/assignments/usd-25f-collection.json");
  const row = receipt.worker;

  assert.equal(receipt.schema_version, "usd-l1-published-assignment-receipt-v1");
  assert.equal(receipt.canonical_register, "D:/trading-agent-data-gatherer/docs/orchestration/projects.json");
  assert.equal(row.id, "usd-25f-collection");
  assert.equal(row.assignment_id, "usd-25f-collection-001");
  assert.equal(row.status, "instructions_published_awaiting_worker");
  assert.equal(row.branch, "workers/usd-25f-521-run-20261210");
  assert.equal(row.path, "D:/trading-agent-data-gatherer");
  assert.equal(row.assignment, "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/35_COLLECTION_DISPATCH_20261221.md");
  assert.equal(readJson("docs/orchestration/projects.json").workers.some((worker) => worker.id === "usd-25f-collection"), false, "the dashboard register copy is untouched: the request embeds it");
  assert.equal(record.dispatch.issued, true);
  assert.equal(record.dispatch.register_row_present, true);
  assert.equal(record.dispatch.register_status, "instructions_published_awaiting_worker");
  assert.equal(record.dispatch.worker_started, false);
  assert.equal(record.dispatch.worker_created, false);
  assert.equal(record.assignment.worker_id, row.id);
  assert.equal(record.assignment.assignment_id, row.assignment_id);

  const prompt = record.dispatch.data_gatherer_vsc_prompt;
  assert.ok(prompt.length > 1500);
  assert.equal(prompt.includes("__REQUIREMENTS_SHA__"), false);
  assert.ok(prompt.includes(REQUIRED_SHA));
  assert.match(prompt, /Assignment usd-25f-collection-001 v1/);
  assert.match(prompt, /A\. Clock and vintage rows \(DQ-02, G7\)/);
  assert.match(prompt, /B\. Collection gap ledger \(DQ-04, G5\)/);
  assert.match(prompt, /C\. Calendar package \(DQ-07, G11\)/);
  assert.match(prompt, /no rule approval, no PA-1, no H1 rerun/);
  assert.match(prompt, /node scripts\/coordination\.js submit --file/);
  assert.match(prompt, /worker_id usd-25f-collection, assignment_id usd-25f-collection-001/);

  const ownerDecisions = record.owner_decisions_open.map((entry) => entry.task_id);
  assert.deepEqual(ownerDecisions, ["DQ-01", "DQ-03", "DQ-06"]);
  assert.equal(record.escalations.length, 2);
  assert.ok(record.escalations.every((line) => line.decision_made_here === false));
});

test("both committed records reproduce from their sources and the request is untouched", () => {
  const requirementsText = JSON.stringify(finalRequirements.buildDocument(), null, 2) + "\n";
  const authorisationText = JSON.stringify(finalRequirements.buildAuthorisation(), null, 2) + "\n";
  const dispatchText = JSON.stringify(collectionDispatch.buildDocument(), null, 2) + "\n";

  assert.equal(readText(finalRequirements.OUT_PATH).replace(/\r\n/g, "\n"), requirementsText);
  assert.equal(readText(finalRequirements.AUTH_PATH).replace(/\r\n/g, "\n"), authorisationText);
  assert.equal(readText(collectionDispatch.OUT_PATH).replace(/\r\n/g, "\n"), dispatchText);
  assert.equal(sha256(requirementsText), REQUIRED_SHA);

  const request = readJson(DOC.request);
  const { request_sha256, ...rest } = request;
  assert.equal(crypto.createHash("sha256").update(JSON.stringify(rest)).digest("hex"), request_sha256);
  assert.equal(request_sha256, "4e2239783e8f0ca187d138a1d8440ff802b80fec1ba0538f10934345046c3f9f");
  assert.equal(request.status, "PENDING_MODEL_APPROVAL");
  assert.equal(request.collection_authorised, false);
});


