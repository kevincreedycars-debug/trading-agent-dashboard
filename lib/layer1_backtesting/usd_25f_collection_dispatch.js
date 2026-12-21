/**
 * The consolidated 25-factor collection dispatch: the Data Gatherer's 2026-12-21 findings, the calendar
 * validation requirement resolved from historical evidence, the seven outstanding work lanes as actionable tasks
 * with named owners, and the assignment published through the existing coordination register.
 *
 * Research only. It approves no rule, signs no PA-1, starts no backtest, touches no live trading path and buys
 * nothing. The coordination transport is a file mailbox: publishing an assignment records it and starts no window.
 */
"use strict";

const SCHEMA = "usd-l1-25f-collection-dispatch-v1";
const AS_OF = "2026-12-21";
const AUTHORITY = "dispatch_record_no_rule_approved_no_pa1_signed";

const DOC = Object.freeze({
  requirements: "data/usd-layer1-inputs/usd-25f-final-requirements-v1.json",
  authorisation: "data/usd-layer1-inputs/usd-25f-collection-authorisation-v1.json",
  integration: "data/usd-layer1-inputs/usd-25f-adjudication-integration-v1.json",
  request: "data/usd-layer1-inputs/usd-25f-collection-request-v1.json",
  contract: "data/usd-layer1-inputs/contract-v1.json",
  packageInputs: "backtester/packages/USD-L1-25F-H1-v0.1.0/inputs.json",
  currencyRule: "lib/layer1_backtesting/usd_25f_calendar_currency_rule.js",
  register: "docs/orchestration/assignments/usd-25f-collection.json",
  canonicalRegister: "D:/trading-agent-data-gatherer/docs/orchestration/projects.json",
  dispatchDoc: "docs/orchestration/USD_25F_COLLECTION_DISPATCH_20261221.md",
  gathererDispatchDoc:
    "D:/trading-agent-data-gatherer/docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/35_COLLECTION_DISPATCH_20261221.md",
  messages: "D:/trading-agent-data-gatherer/docs/orchestration/AGENT_MESSAGES.md",
});

/** The Data Gatherer's Phase 4, 5 and 6 findings, incorporated. Receipts are private and cited by hash. */
const DATA_GATHERER_FINDINGS = Object.freeze({
  recorded_from: "D:/trading-agent-data-gatherer/.local/usd25f/out on 2026-12-21 (private, not committed)",
  phase4_dgs2_readback: {
    receipt: { path: "usd-25f-phase4-verification-20261221.json", bytes: 27849, sha256: "351de63bd49ed5753a1351c6a1c476d969535e63d66b42b44cb32b1be575700f" },
    report: { path: "usd-25f-phase4-report-20261221.md", bytes: 14932, sha256: "27945be0f1b7077d8fb1313c3c7d9ed4c292635ff8cc6e445b24e16cab8865d7" },
    finding:
      "DGS2 is stored for 521 of 521 sessions at package version 6 (data_gatherer_current_session_packages: 521 rows, completeness COMPLETE, verification PARTIALLY_VERIFIED, decision NO_CALL, label PENDING); nothing was re-downloaded.",
  },
  phase5_dgs2_gap_workflow: {
    receipt: { path: "usd-25f-phase5-dgs2-gap-workflow-deployment-20261221.json", bytes: 9734, sha256: "463f3acfef77827bc9458e675cb11d35d13963c0a880e81b205f2bff60544e28" },
    inventory_after: { path: "usd-25f-phase5-supabase-inventory-postdeploy-20261221.json", bytes: 25830, sha256: "0bda71cb41a9047f707a8814fc2ec7dcc829d581cbd01a5d1dc3fb376e602417" },
    workflow_id: "PEaFrqJuUZBxpTYE",
    finding:
      "the gap-only DGS2 workflow is deployed and active, daily 06:20 Europe/London, 19 nodes, version 6; two webhook executions (8123, 8124) ended at the gap gate with requested 521, stored 521, gap missing 0 and 0 provider calls; the deployed definition equals the committed file and no row was written",
    migration_at_that_time: "the 20261124 migration was reported NOT_APPLIED and the gap workflow did not need it",
  },
  phase6_migration: {
    receipt: { path: "usd-25f-phase6-migration-20261124-applied-20261221.json", bytes: 4569, sha256: "be9a17f9bf4576a84f49aa0c4012fc35042300c116a914ea27bd00d6780fe16e" },
    migration: "supabase/migrations/20261124_usd_l1_input_observations.sql",
    finding:
      "applied through the existing Management API route on project eaolqbrlywczinfordvg after the re-run defect (create view -> create or replace view, commit 284dfc53d in the data-gatherer repo) was fixed; usd_l1_input_runs, usd_l1_input_packages and usd_l1_input_packages_current exist, provenance columns are present, anon and authenticated have no privilege and service_role reads all three; 0 rows changed; U12 is closed for the warehouse clocks and the input tables",
    supersedes: "the earlier 'no DB password/PAT' conclusion and the phase 5 NOT_APPLIED state",
  },
  phase6_supabase_holdings: {
    receipt: { path: "usd-25f-phase6-supabase-holdings-census-20261221.json", bytes: 15046, sha256: "169d8dcd5ec9d33ffa340759159ff3195fc88d9a98760efa9f1d0058bb603e51" },
    finding:
      "historical_macro_series holds 22,838 rows over 22 series keys; the warehouse can close at most the 35-session tail of broad and spread for 33 of those 35 sessions from series already stored (us_2y_yield 498/521 tail 33/35, de_2y_yield 505/521 tail 35/35, us_10y_real_yield 498/521 tail 33/35, broad_dollar 499/521 tail 33/35); nothing it holds helps vix (472/521, tail 0), ice (dxy_level 456/521 is not ICE DXY and ends 2026-09-25), gold (neither xauusd_spot nor gold_spot_usd is the LBMA Gold Price PM), qqq (qqq_nq_proxy is an NDX proxy ending 2026-09-30), calendar (none), F16, F21, F22 (credit_spread_hy 0 rows) or F7/F25 (historical_economic_events has 0 in-window rows); no new account or expenditure is needed for anything the holdings support",
  },
  phase6_calendar_candidate: {
    candidate: { path: "usd-25f-phase6-calendar-candidate-20261221.json", bytes: 12686, sha256: "c0a08c73e2d081e0c23544decdb55eca9f4ffe6b2464c3c0194ba00b6000d4a0" },
    validation: { path: "usd-25f-phase6-calendar-candidate-validation-20261221.json", bytes: 6676, sha256: "ee356700da96a50e5568c67c4227804b6ddfb69d9c29c65b17c5437e8580f7a7" },
    d1_inventory: { path: "d1-calendar-archive-inventory-20261220.json", bytes: 3142444, sha256: "0a46dd5a1c8ad0e84d903123e1fbf87267a5a9d4fdca1e8c43fea038a08ebafe" },
    candidate_sha256: "8a873936c1cab5aff0b4ba9d88128252a7911406c4c185aca9bdac71be385bb0",
    finding:
      "the candidate calendar.json (h1-evidence-v1 shape, candidate true, not sealed, not staged into v8) carries 474 of 521 records; 397 sessions verified zero, 76 one, 1 two; counted releases: Employment Situation 24, CPI 21, FOMC 14, Personal Income and Outlays 11, advance GDP 8; 47 sessions have no record and stay unknown; under the contract's 24 h bound the project validator reports 474 present, 8 eligible, 47 missing_value and 466 stale_or_unproven, overall eligible cells 3,894 against 3,886 in v8",
  },
  phase6_rapidapi: {
    finding:
      "the paid RapidAPI subscription already in use covers the window (27 monthly slices, 6,510 rows, 198 events, 2024-09-03 to 2026-11-30) but carries no schedule-vintage field: lastUpdated is a row-edit stamp and the stored surprise is vendor-derived with no as-of time, so it cannot serve F23/F24 schedule vintage or F7/F25; the forward capture holds dated point-in-time proof for 2026-12-08 to 2027-03-08 only (4 requests, 605 rows, quota 869 -> 865 against a stop floor of 100) and is the D7 maintenance lane, next extension due around March 2027; no quota was spent in phase 6 and no purchase was made",
    limitations: [
      "no schedule-vintage field (lastUpdated is a row-edit stamp, not a publication clock)",
      "consensus has no as-of time and the stored surprise is vendor-derived",
      "coverage inside the window is third-party and present-day, so it cannot establish what was known at a past cutoff",
      "forward capture covers 2026-12-08..2027-03-08 only; quota stop floor 100",
    ],
  },
  phase6_open_items: {
    data_gatherer_not_yet_done: [
      "D2 H.10 correction episodes",
      "D3 German leg identity/revision evidence (de_2y_yield 505/521 already covers the natural input)",
      "D5 first-print archive check",
      "D6 Cboe close availability",
      "D7 forward calendar maintenance",
      "D8 intraday tail (needs the owner's export entitlement confirmation)",
    ],
  },
});

/**
 * The calendar validation requirement resolved from historical evidence (CAL-RULE-2).
 *
 * The numbers are the D1 archive inventory's own counts for the 521 sessions 2024-12-02..2026-11-30, read on
 * 2026-12-21; the rule itself is implemented in usd_25f_calendar_currency_rule.js and was evaluated against the
 * D1 rows on the same day.
 */
const CALENDAR_RESOLUTION = Object.freeze({
  defect: {
    contract: DOC.packageInputs,
    field: "calendar.max_age_hours",
    value: 24,
    blocked_code: "rule_defect_freshness",
    declared_by: "backtester/packages/USD-L1-25F-H1-v0.1.0/inputs.json",
    why: "the validator computes fresh = cutoff - observed <= max_age_hours on the archived capture instant; for a release schedule that measures the archive's capture cadence, not whether the schedule version in force at the cutoff was the one read",
  },
  historical_evidence: {
    receipt: { path: "d1-calendar-archive-inventory-20261220.json", bytes: 3142444, sha256: "0a46dd5a1c8ad0e84d903123e1fbf87267a5a9d4fdca1e8c43fea038a08ebafe", created_at: "2026-12-20T13:51:26.924Z" },
    route: "Internet Archive CDX API and raw (id_) snapshot replay over public HTTPS; no credentials, no purchase, no account",
    sessions: 521,
    sessions_with_pre_cutoff_capture_for_all_four_families: 521,
    no_capture_sessions: 0,
    sessions_all_four_families_verified: 474,
    session_states: { verified_schedule: 162, verified_no_releases: 324, unverified: 35 },
    unverified_source_session_pairs: 60,
    per_source: {
      bls_cpi: { verified: 508, printed_last_modified: 0, snapshot_age_hours: { min: 0.04, p50: 102.97, p90: 347.9, max: 818.69 }, within_24h: 77, within_7d: 353 },
      bls_employment_situation: { verified: 484, printed_last_modified: 0, snapshot_age_hours: { min: 0.17, p50: 141.81, p90: 530.36, max: 1014.35 }, within_24h: 50, within_7d: 272 },
      bea_schedule: { verified: 511, printed_last_modified: 511, snapshot_age_hours: { min: 0.05, p50: 49.23, p90: 167.35, max: 353.68 }, within_24h: 156, within_7d: 461 },
      fed_fomc_calendar: { verified: 521, printed_last_modified: 521, snapshot_age_hours: { min: 0.09, p50: 27.13, p90: 97.39, max: 433.4 }, within_24h: 237, within_7d: 504 },
    },
    stated_schedule_lead_days_beyond_session: {
      bls_cpi: { p50: 191, p10: 63, max: 424, at_least_30d: 486 },
      bls_employment_situation: { p50: 193, p10: 42, max: 417, at_least_30d: 453 },
      bea_schedule: { p50: 173, p10: 33, max: 356, at_least_30d: 463 },
      fed_fomc_calendar: { p50: 161, p10: 15, max: 343, at_least_30d: 447 },
    },
    under_the_contract_24h_bound: { sessions_eligible: 8, sessions_stale_or_unproven: 466, sessions_missing: 47 },
    what_the_evidence_shows: [
      "every session has a pre-cutoff archived capture of all four official schedule pages; publication before the cutoff is provable for all 521",
      "474 of 521 sessions have all four family schedules verified with a stated schedule covering the session date; 47 sessions remain unknown because a family page was empty or did not state the session's period",
      "the captured pages state a schedule a median of 161 to 193 days beyond the session date, so the schedule is a forward publication whose currency is a version, not an age",
      "BEA (511 of 511 verified rows) and the Fed (521 of 521) print their own last-modified date and in every case it is at or before the capture instant; the BLS pages print none, so the capture instant is their publication upper bound",
      "the 24 h bound admits 8 of the 474 fully evidenced sessions, so it rejects evidence for a reason unrelated to accuracy",
    ],
  },
  resolved_requirement: {
    id: "CAL-RULE-2",
    decided_at: AS_OF,
    decided_by:
      "owner instruction of 2026-12-21 to resolve the calendar validation requirements using historical evidence without weakening the accuracy requirements",
    summary:
      "a family's schedule evidence is admissible when the official schedule version in force at the cutoff is proven by an archived capture strictly before the cutoff, digest-verified, non-empty, stated to cover the session date, carrying a publication bound at or before the capture, with any reschedule recorded under both the original and replacing schedules",
    implementation: { path: DOC.currencyRule, entry: "evaluateSession", clauses: ["C1", "C2", "C3", "C4", "C5", "C6"] },
    accuracy_not_weakened: [
      "the schedule must be published before the cutoff; no capture at or after the cutoff is admissible",
      "every family must be admissible or the session stays unknown; an unverified family is never filled",
      "the page must state a schedule covering the session date and its own year, and the body must hash to the archive digest",
      "a publication bound is stored beside every release and must not postdate the capture",
      "a reschedule is recorded under both the original and the replacing schedule",
      "the count stays the scheduled releases in [cutoff, endpoint) over the five declared families and nothing else",
    ],
    outcome_on_the_d1_rows: {
      sessions_verified: 472,
      sessions_unknown: 49,
      verified_under_the_old_24h_bound: 8,
      sessions_downgraded_from_d1: ["2024-12-30", "2024-12-31"],
      why_downgraded:
        "the BEA page captured 2024-12-25 states its last release on 2024-12-27 with a 2024 year header, so it cannot speak to 2024-12-30 or 2024-12-31; D1 had counted both as verified_no_releases and clause C4 records them as unknown instead",
      recomputed_here: "evaluated session by session against the D1 rows on 2026-12-21 with the rule's own evaluateSession",
    },
    required_contract_change: {
      file: DOC.packageInputs,
      field: "calendar.max_age_hours",
      from: 24,
      to: "the CAL-RULE-2 schedule-currency requirement",
      owner: "V2 owner with the coordinator (task DQ-08)",
      applied: false,
      why_not_applied_here:
        "the H1 package is the declared engine contract; amending it is a contract change, not a rotation on the collection lane, and it is recorded as a task rather than made silently",
    },
    not_established_by_this_resolution: [
      "a publisher publication time before the capture: the capture instant is a conservative upper bound and the printed last-modified date is the publisher's own statement",
      "anything for the 49 sessions that stay unknown",
      "that a reschedule did or did not happen between two captures where the stated schedule is identical",
      "any factor-ready or approved rule: F23 and F24 stay calendar context, never a vote",
    ],
  },
});

/**
 * The seven outstanding work lanes, consolidated into tasks with named owners, plus the contract amendment the
 * calendar resolution creates. Three are Data Gatherer work and are issued; the rest are owner or research
 * decisions and are named, not dispatched as collection.
 */
const TASKS = Object.freeze([
  {
    task_id: "DQ-01",
    lane: "source_access_verdict",
    gap: "G6",
    owner: "Strategy owner",
    actor_kind: "owner_decision",
    factors: ["F1", "F6", "F10", "F11", "F15", "F16", "F22"],
    work: [
      "record the source-access verdict and the storage or derived-reuse terms for each route before any write",
      "the stored or public routes are settled; the open terms are Cboe (F1), OANDA (F6), ICE (F11), QQQ/Nasdaq (F10), positioning or skew (F16) and the excluded credit series (F22)",
    ],
    resolved_here: [
      "F5 label: CH-F5 accepts DTWEXBGS as a broad dollar index, explicitly not DXY",
      "F6: OANDA XAU/USD one-hour proxy approved as the H1 gold input under H1-A03; the factor stays NOT ACCEPTED while permission and vintage are open",
    ],
    still_owner: [
      "Cboe storage/reuse wording",
      "OANDA terms",
      "ICE DXY licensing and the official DXY path",
      "QQQ official close source (BT-103)",
      "positioning or skew source (BT-112)",
      "F22 written permission (BT-109)",
    ],
    status: "open_owner_decision",
  },
  {
    task_id: "DQ-02",
    lane: "data_gatherer_clock_and_vintage",
    gap: "G7",
    owner: "Data Gatherer",
    actor_kind: "data_gatherer_work",
    factors: ["F1", "F2", "F3", "F4", "F5", "F7", "F18", "F19", "F21", "F25"],
    work: [
      "record the publication-clock row and the vintage row for each collected input; no new download is implied where the series is already stored",
      "D2 H.10 correction episodes; D3 German leg identity and revision evidence (de_2y_yield 505/521 already stored); D6 Cboe close availability; D5 first-print archive check on the stored releases",
    ],
    acceptance: [
      "every one of the ten inputs carries a clock row (publisher, stated time, timezone, publish lag) and a vintage row (as-of source, ALFRED or archive, receipt) or an explicit 'no archive' record",
      "a clock that is reconstructed rather than receipted says so",
      "the 521 sessions stay the unit and no date is filled or carried forward",
    ],
    status: "issued",
    dispatch: { worker_id: "usd-25f-collection", assignment_id: "usd-25f-collection-001", section: "A" },
  },
  {
    task_id: "DQ-03",
    lane: "owner_model_approval",
    gap: "G10",
    owner: "Owner / Coordinator",
    actor_kind: "owner_decision",
    factors: ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12", "F13", "F14", "F15", "F16", "F17", "F18", "F19", "F20", "F21", "F22", "F23", "F24", "F25"],
    work: [
      "ratify the factor rules and sign PA-1; the frozen experimental rulebook v1 and the draft v2 rulebook are not an approved rule",
      "the role reconciliation and the final requirements record settle the data side only; no rule is approved here",
    ],
    still_owner: [
      "PA-1 executable and frozen rule version",
      "the F13 1.0 gate floor",
      "the F12 threshold contradiction",
      "F21 role (G9)",
      "the F9 interaction membership (A-15)",
      "the F17 clock mapping (A-14)",
    ],
    status: "pending_not_signed",
  },
  {
    task_id: "DQ-04",
    lane: "data_gatherer_collection",
    gap: "G5",
    owner: "Data Gatherer",
    actor_kind: "data_gatherer_work",
    factors: ["F3", "F5", "F6", "F10", "F11", "F12", "F14", "F19", "F23", "F24"],
    work: [
      "collect the exact missing and stale session dates for the observations the 2026-12-21 authorisation permits, with each date's reason",
      "close the 35-session tail of broad and spread for the 33 sessions the stored US and German legs support (phase 6 holdings); record the 2 without a US leg as missing",
      "keep the 107 stale broad sessions stale under the H.10 weekly cadence against the declared age policy",
      "record the v8 gaps that remain open with their reason: qqq 35 (quarantined), ice 44 (no licensed ICE DXY route), gold 7 (venue closures with no 05:00 bar)",
    ],
    acceptance: [
      "a per-date ledger for each observation: date, state, reason code, source, capture or receipt hash",
      "no fill, default or carry-forward; a closure or a missing bar is recorded individually",
      "no download, purchase, account or new credential; existing access only",
      "the calendar is not re-collected here: DQ-07 packages it",
    ],
    status: "issued",
    dispatch: { worker_id: "usd-25f-collection", assignment_id: "usd-25f-collection-001", section: "B" },
  },
  {
    task_id: "DQ-05",
    lane: "research_binding",
    gap: "G8",
    owner: "Research owner / Astra",
    actor_kind: "research_decision",
    factors: ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F12", "F13", "F15", "F16", "F17", "F21", "F22", "F25"],
    work: [
      "confirm the binding of each of the 25 chains to a declared input, or record that no approved mapping exists",
      "the ten unmapped factors keep the smallest decision stated in the adjudication trace",
    ],
    resolved_here: [
      "six role disagreements reconciled from the Research Library registration: F3 direction counted once, F8 direction with the archive staged, F12 direction with the instrument missing, F13 inactive, F23 and F24 calendar context",
      "F5 and F6 supported decisions recorded, neither promoted to a model mapping",
      "F21 and F22 recorded as excluded by research",
    ],
    still_owner: [
      "the ten unmapped factors' approved mappings (none approved)",
      "F8 labelling extractor (OJ-2) and prior comparator",
      "F16 candidate source",
      "F12 DXY intraday instrument",
      "F21 slope-only or term-premium role and the ACM vintage",
      "F22 inclusion or exclusion of the requirement row",
    ],
    status: "partially_resolved_here",
  },
  {
    task_id: "DQ-06",
    lane: "owner_consensus_rights",
    gap: null,
    owner: "Owner (consensus rights) / Research owner",
    actor_kind: "owner_decision",
    factors: ["F7", "F25"],
    work: [
      "authorise or refuse a licensed historical pre-release consensus archive with an as-of timestamp and a first-print archive",
      "this needs a payment or a licence: it is escalated, not resolved here, and no purchase was made",
    ],
    resolved_here: [
      "the RapidAPI subscription in use cannot serve F7/F25: no schedule-vintage field, no consensus as-of time, vendor-derived surprise (phase 6)",
      "F7 and F25 share one archive and are not two datasets",
    ],
    still_owner: ["authorise or refuse the licensed archive (BT-108)", "the standardisation scale (coordinator)"],
    status: "open_owner_decision",
    escalation: "payment_or_licence",
  },
  {
    task_id: "DQ-07",
    lane: "data_gatherer_calendar_packaging",
    gap: "G11",
    owner: "Data Gatherer",
    actor_kind: "data_gatherer_work",
    factors: ["F23", "F24"],
    work: [
      "package calendar.json from the D1 pre-cutoff archive under CAL-RULE-2 and stage it for a new dataset version under the coordinator's seal; do not edit dataset v8",
      "record the 49 sessions that stay unknown (472 verified, 49 unknown) with the family and reason; no vacuous digest match",
    ],
    acceptance: [
      "every record names the four family captures, instants, digests and stated coverage, and the publication bound",
      "the bundle digest is computed over a non-empty bundle and read back equal",
      "a session that fails any CAL-RULE-2 clause is recorded as unknown, not empty and not zero",
    ],
    status: "issued",
    dispatch: { worker_id: "usd-25f-collection", assignment_id: "usd-25f-collection-001", section: "C" },
  },
  {
    task_id: "DQ-08",
    lane: "calendar_contract_amendment",
    gap: "G11 (rule side)",
    owner: "V2 owner with the coordinator",
    actor_kind: "technical_decision_resolved",
    factors: ["F23", "F24"],
    work: [
      "apply CAL-RULE-2 to the H1 package's calendar input: replace calendar.max_age_hours (24) with the schedule-currency requirement",
      "re-validate the candidate bundle under the amended requirement and record the overall eligible and ready counts",
    ],
    resolved_here: ["the requirement itself, its six clauses and its executable implementation in usd_25f_calendar_currency_rule.js"],
    acceptance: [
      "the package verify still passes after the amendment",
      "the validator reproduces 472 verified and 49 unknown on the D1 rows",
      "no rule is approved and no PA-1 is signed by the amendment",
    ],
    status: "issued_to_v2_owner",
  },
]);

/** The published assignment: one new worker row in the canonical coordination register. */
const ASSIGNMENT = Object.freeze({
  worker_id: "usd-25f-collection",
  assignment_id: "usd-25f-collection-001",
  path: "D:/trading-agent-data-gatherer",
  branch: "workers/usd-25f-521-run-20261210",
  assignment: "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/35_COLLECTION_DISPATCH_20261221.md",
  status: "instructions_published_awaiting_worker",
  sections: [
    { section: "A", task_id: "DQ-02", title: "Publication-clock and vintage rows (G7)" },
    { section: "B", task_id: "DQ-04", title: "Missing and stale dates for the permitted observations (G5)" },
    { section: "C", task_id: "DQ-07", title: "calendar.json from the D1 archive under CAL-RULE-2 (G11)" },
  ],
  owns: [
    "acquisition/samples/clock-and-vintage-rows-20261221.json",
    "acquisition/samples/collection-gap-ledger-20261221.json",
    "acquisition/samples/calendar-package-20261221.json",
  ],
});

const VSC_PROMPT_TEMPLATE = `You are the Data Gatherer window, branch workers/usd-25f-521-run-20261210 in D:/trading-agent-data-gatherer, with your private evidence under .local/usd25f (keep it; do not reset uncommitted work).

Read these first, without touching git branches or checking anything out:
  - D:/trading-agent-dashboard-codex/data/usd-layer1-inputs/usd-25f-collection-authorisation-v1.json
    the owner instruction of 2026-12-21: verification and collection no longer wait for model approval
  - D:/trading-agent-dashboard-codex/data/usd-layer1-inputs/usd-25f-final-requirements-v1.json
    sha256 __REQUIREMENTS_SHA__; 25 finalised factors, shared inputs collected once, F21 and F22 excluded
  - D:/trading-agent-dashboard-codex/data/usd-layer1-inputs/usd-25f-collection-dispatch-v1.json
    the consolidated dispatch; tasks DQ-02, DQ-04 and DQ-07 are issued to you
  - docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/35_COLLECTION_DISPATCH_20261221.md

Assignment usd-25f-collection-001 v1. Three sections; file one private JSON response per section.

A. Clock and vintage rows (DQ-02, G7) - for the ten inputs that need them (F1, F2, F3, F4, F5, F7, F18, F19, F21, F25): record the publication-clock row (publisher, stated time, timezone, publish lag) and the vintage row (as-of source, ALFRED or archive, receipt) for each input, or an explicit "no archive" record. No new download is implied where the series is already stored. Include D2 H.10 correction episodes, D3 German leg identity and revision evidence (de_2y_yield 505/521 already stored), D6 Cboe close availability and the D5 first-print archive check.

B. Collection gap ledger (DQ-04, G5) - for the observations the authorisation permits: close the 35-session tail of broad and spread for the 33 sessions your stored US and German legs support and record the 2 without a US leg as missing; keep the 107 stale broad sessions stale under the H.10 weekly cadence; record each open v8 gap with its reason (qqq 35 quarantined, ice 44 with no licensed ICE DXY route, gold 7 venue closures with no 05:00 bar). One row per date per observation: date, state, reason code, source, capture or receipt hash. No fill, default or carry-forward.

C. Calendar package (DQ-07, G11) - build calendar.json from the D1 pre-cutoff archive under CAL-RULE-2 (lib/layer1_backtesting/usd_25f_calendar_currency_rule.js), which replaces calendar.max_age_hours 24 for the schedule input; stage it for a new dataset version under the coordinator's seal and do not edit dataset v8. Expect 472 sessions verified and 49 unknown (the 2024-12-30 and 2024-12-31 sessions D1 counted are unknown under the stricter clause C4). Every record names the four family captures, instants, digests, stated coverage and the publication bound; no vacuous digest match.

Boundaries: no purchase, subscription, trial, account, credit spend or provider enquiry; no rule approval, no PA-1, no H1 rerun, no score, no directional call, no trading action; no dataset v8 edit; no proxy relabelled or substituted.

Return, for each section: the private file path and its sha256, the task_id (DQ-02 / DQ-04 / DQ-07) and version, the requirement sha256 __REQUIREMENTS_SHA__, every negative result retained, and any date, family or input you could not close with the exact reason. File each response through the coordination mailbox from the canonical root:
  node scripts/coordination.js submit --file <response.json>
with worker_id usd-25f-collection, assignment_id usd-25f-collection-001 and a distinct submission_id per section.`;

const WHAT_THIS_DOES_NOT_ESTABLISH = Object.freeze([
  "It approves no rule and signs no PA-1: every rulebook row stays unapproved, approved_model_mappings is 0 and PA-1 is pending_not_signed.",
  "It runs no backtest, recomputes no score and makes no directional call or trading action.",
  "It buys nothing, opens no account and spends no API credit: the RapidAPI quota was not touched and the consensus archive stays an owner decision.",
  "It edits no dataset: dataset v8 stays sealed with the calendar bundle absent; the migration applied in phase 6 is the Data Gatherer's own change and a seal stays a coordinator step.",
  "Publishing the assignment starts no worker: the coordination transport is a file mailbox and a register row, and the worker window still has to be opened and file its own submissions.",
  "It does not make a factor ready: 0 of 25 factors are ready and the reader stays NO_APPROVED_READER.",
  "It does not replace the original research: the six role resolutions quote the registration and the adjudication and choose no rule.",
]);

const sha256 = (text) => require("node:crypto").createHash("sha256").update(text).digest("hex");

/** Build the collection dispatch record. `register` is the canonical coordination register as parsed. */
function buildCollectionDispatch(input) {
  const { requirements, requirementsText, integration, register } = input;
  const requirementsSha = sha256(requirementsText);
  const prompt = VSC_PROMPT_TEMPLATE.replace(/__REQUIREMENTS_SHA__/g, requirementsSha);
  const workers = (register && (register.workers || (register.worker ? [register.worker] : []))) || [];
  const row = workers.find((worker) => worker.id === ASSIGNMENT.worker_id) || null;
  const issued = Boolean(row && row.status === ASSIGNMENT.status && row.assignment_id === ASSIGNMENT.assignment_id);

  const tasksByStatus = {};
  for (const task of TASKS) tasksByStatus[task.status] = (tasksByStatus[task.status] || 0) + 1;

  const ownerDecisions = TASKS.filter((task) => task.actor_kind === "owner_decision").map((task) => ({
    task_id: task.task_id,
    owner: task.owner,
    lane: task.lane,
    still_owner: task.still_owner || [],
  }));

  return {
    schema_version: SCHEMA,
    as_of: AS_OF,
    research_only: true,
    authority: AUTHORITY,
    requirements: {
      record: DOC.requirements,
      sha256: requirementsSha,
      factors: requirements.counts.factors,
      collection_permitted_factors: requirements.counts.collection_permitted_factors,
      observations: requirements.counts.observations,
      approved_model_mappings: requirements.approved_model_mappings,
    },
    authorisation: {
      record: DOC.authorisation,
      text: "Separate source verification and collection from model approval. Pending model approval must not block independent, permitted data gathering.",
      request_status_stays: integration.model_approval ? integration.model_approval.request_status || "PENDING_MODEL_APPROVAL" : "PENDING_MODEL_APPROVAL",
    },
    data_gatherer_findings: DATA_GATHERER_FINDINGS,
    calendar_requirement_resolution: CALENDAR_RESOLUTION,
    tasks: TASKS,
    assignment: ASSIGNMENT,
    dispatch: {
      issued,
      channel:
        "the existing coordination system: docs/orchestration/projects.json in the canonical root D:/trading-agent-data-gatherer, an assignment document and an AGENT_MESSAGES entry",
      register: DOC.register,
      register_note:
        "the register row is published in the canonical register; the committed receipt carries that row byte for byte, and the dashboard repository copy of projects.json is left untouched because the collection request embeds it and its fingerprint must stay unchanged",
      canonical_register: DOC.canonicalRegister,
      register_row_present: Boolean(row),
      register_status: row ? row.status : null,
      assignment_document: DOC.gathererDispatchDoc,
      message_log: DOC.messages,
      record_document: DOC.dispatchDoc,
      worker_started: false,
      worker_created: false,
      mailbox_note:
        "the coordination transport is a submission and reply mechanism; publishing the assignment records it in the register with status instructions_published_awaiting_worker and starts no window",
      next_actor: "the Data Gatherer window on D:/trading-agent-data-gatherer, branch workers/usd-25f-521-run-20261210",
      data_gatherer_vsc_prompt: prompt,
    },
    owner_decisions_open: ownerDecisions,
    escalations: [
      {
        what: "a licensed historical pre-release consensus archive with an as-of timestamp and a first-print archive for F7 and F25",
        why: "needs a payment or a licence; the RapidAPI subscription in use carries no as-of consensus and no schedule vintage",
        owner: "Owner (consensus rights)",
        task_id: "DQ-06",
        decision_made_here: false,
      },
      {
        what: "an ICE DXY or same-source intraday dollar path for F11 and F12",
        why: "the official DXY path is not licensed; the EUR/USD and USD/JPY mirrors are proxies and the EUR/USD tape is not the DXY range",
        owner: "Strategy owner",
        task_id: "DQ-01",
        decision_made_here: false,
      },
    ],
    counts: {
      tasks: TASKS.length,
      tasks_by_status: tasksByStatus,
      tasks_issued_to_data_gatherer: TASKS.filter((task) => task.dispatch).length,
      tasks_owner_decision: ownerDecisions.length,
      tasks_resolved_here: TASKS.filter((task) => (task.resolved_here || []).length > 0).length,
      data_gatherer_findings_incorporated: Object.values(DATA_GATHERER_FINDINGS).filter(
        (entry) => entry && typeof entry === "object" && typeof entry.finding === "string"
      ).length,
      calendar_sessions_verified_under_cal_rule_2: CALENDAR_RESOLUTION.resolved_requirement.outcome_on_the_d1_rows.sessions_verified,
      calendar_sessions_unknown_under_cal_rule_2: CALENDAR_RESOLUTION.resolved_requirement.outcome_on_the_d1_rows.sessions_unknown,
      approved_model_mappings: 0,
      pa1_signed: false,
    },
    what_this_does_not_establish: WHAT_THIS_DOES_NOT_ESTABLISH,
  };
}

module.exports = {
  SCHEMA,
  AS_OF,
  AUTHORITY,
  DOC,
  DATA_GATHERER_FINDINGS,
  CALENDAR_RESOLUTION,
  TASKS,
  ASSIGNMENT,
  VSC_PROMPT_TEMPLATE,
  WHAT_THIS_DOES_NOT_ESTABLISH,
  buildCollectionDispatch,
  sha256,
};
