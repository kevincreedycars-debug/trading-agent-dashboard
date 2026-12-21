/**
 * Final 25-factor USD data requirements and the role reconciliation behind them.
 *
 * Takes the Phase 4 adjudication integration record and reconciles the six factor-role disagreements it listed
 * against the original research registration (the Research Library's factor-chain entries and the stage-3
 * adjudication prompt that carries them), the 2026-11-04 adjudication rows, the frozen rulebook and the resolved
 * requirements log. It then states, for every one of the 25 factors, the role finally recorded and the observation
 * the permanent data gathering system must hold, with shared inputs collected once and the research-supported
 * exclusions preserved.
 *
 * Nothing here approves a rule, signs PA-1, promotes a draft, edits the request or the register, or decides a
 * model mapping. Collection is separated from model approval by the accompanying owner-instruction record.
 * Research only: pure definitions and a join; no network, no storage write and no model change.
 */
"use strict";

const crypto = require("node:crypto");

const SCHEMA = "usd-l1-25f-final-requirements-v1";
const AUTH_SCHEMA = "usd-l1-25f-collection-authorisation-v1";
const AS_OF = "2026-12-21";
const AUTHORITY = "requirements_finalised_no_rule_approved_no_pa1_signed";

const DOC = Object.freeze({
  integration: "data/usd-layer1-inputs/usd-25f-adjudication-integration-v1.json",
  request: "data/usd-layer1-inputs/usd-25f-collection-request-v1.json",
  rulebookV1: "config/usd_l1_factor_rulebook_v1.json",
  contract: "data/usd-layer1-inputs/contract-v1.json",
  catalog: "data/research-library/catalog.json",
  resolution: "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/04_RESOLUTION_LOG.md",
  promptDir: "docs/research/factors/usd",
});

const sha256 = (text) => crypto.createHash("sha256").update(text).digest("hex");

/**
 * The six recorded role disagreements, resolved against the original adjudication research.
 *
 * Each entry names the role the Research Library registered for the factor chain (`factor_role` in
 * `data/research-library/catalog.json`, repeated in the factor's stage-3 adjudication prompt), the treatment the
 * 2026-11-04 adjudication gave it, the role the request and the frozen rulebook v1 carry, and the single role
 * finally recorded for data collection.
 */
const ROLE_RESOLUTIONS = Object.freeze({
  F3: {
    reconciled_role: "direction_counted_once",
    resolution:
      "F3 is a directional candidate. The Research Library registers the chain as direction and the 2026-11-04 adjudication labels it direction (relative-policy mechanism survives). The request's counted_elsewhere is not a different finding: it is rulebook v1's single-vote resolution of the duplicate with rates.relative-front-end-delta, because both read the one input:spread differential. The observation is collected once and read by both; which row casts the vote is named by the decision file at PA-1, not here.",
    requirement_effect:
      "none: one shared observation input:spread (us_2y_yield and de_2y_yield) is collected once for F3 and F19; no second series is requested and neither chain is dropped",
  },
  F8: {
    reconciled_role: "direction_archive_staged",
    resolution:
      "F8 is a directional candidate whose data was absent. The Research Library registers the chain as direction ('research blocked on data access') and the request agrees. The adjudication's missing is a data-state finding of 2026-11-04 ('no historical Fed-bias snapshots or statement archive exist at the cutoff', and an unversioned hawkish/dovish word is excluded), not a role. A 23-statement FOMC archive with stated release times is now staged (2024-01-31 to 2026-10-28) and rulebook v1 writes RG-2 from it; the labelling extractor is a development assumption excluded from score and gates and open as OJ-2.",
    requirement_effect:
      "the five F8 requirement observations stand (statements archive, release timestamps, prior comparator, extractor id/version, expectation reference); the archive half is staged and the extractor is a research question, not missing data",
  },
  F12: {
    reconciled_role: "direction_instrument_missing",
    resolution:
      "F12 is a directional candidate whose admissible instrument does not exist at the cutoff. The Research Library registers the chain as direction and the request agrees. The adjudication's missing is a data-state finding: the range needs a same-source intraday dollar path and a cutoff quote and neither exists, and it states that a EUR/USD-only range would be a different instrument not adopted under the dollar's name. The contract's eurusd_h1_tape route is therefore not the observation for this factor; the requirement's two requests (DXY observations in the frozen window, cutoff quote C) are the observation.",
    requirement_effect:
      "req:dxy-observations-in-the-frozen-window and req:cutoff-quote-c stay as written; the EUR/USD tape is not substituted; the RG-3 0.70/0.30 threshold against the frozen row's 'no band, no threshold' is a rule question for PA-1 and does not block collection of a DXY intraday path",
  },
  F13: {
    reconciled_role: "inactive_diagnostic_only",
    resolution:
      "The Research Library registered the chain as an abstention gate. The 2026-11-04 adjudication declined that role: dispersion evidence is not evidence of superior no-call decisions for the exact session, same-source intraday dollar returns are absent, and an equity or gold volatility proxy would describe a different asset. Rulebook v1 makes the row inactive with no signals and records its inputs as collected for the quality gate as a diagnostic. The role finally recorded is inactive; the request's inactive is right and the adjudication's missing is the data state of an inactive row.",
    requirement_effect:
      "no observation is acquired for a vote or a gate floor; the two EUR/USD volatility diagnostics are monitoring-only and are not a factor requirement; the unsupported 1.0 gate floor reaching RG-4 is recorded for PA-1, not treated as a data requirement",
  },
  F23: {
    reconciled_role: "calendar_context",
    resolution:
      "The Research Library registered the chain as a quality gate. The 2026-11-04 adjudication is the only one rated better than blocked (Partial) and finds calendar context valid if archived, with direction, confidence and abstention effects unmeasured; it does not make the chain a gate. Rulebook v1 assigns calendar_window: the window is recorded beside the call and never votes. The request's calendar_window is therefore the supported role and the adjudication's missing is the absent schedule at the cutoff, which the D1 pre-cutoff archive now supplies for 472 of 521 sessions.",
    requirement_effect:
      "input:calendar stays the observation for F23 and F24, read once; the schedule-currency requirement (CAL-RULE-2) replaces the 24 h capture-age bound; 49 sessions stay unknown and are recorded, not filled",
  },
  F24: {
    reconciled_role: "calendar_context",
    resolution:
      "The Research Library registered the chain as regime. The 2026-11-04 adjudication finds distance observable context if the schedule is archived, not an established direction or measured positioning, and forbids filling zero or infinity for 'no known event'. Rulebook v1 keeps it a description refused as a signal. The role finally recorded is calendar_context, not regime; missing is the absent archive at the cutoff.",
    requirement_effect:
      "the same input:calendar observation as F23, with an explicit unknown state and no zero or infinity fill; the distance tie-break (earliest instant, then importance, then lexical id) is a rule detail for PA-1",
  },
});

/**
 * The final requirement state of each factor for the permanent data gathering system.
 *
 * `collection_permitted` answers one question only: may the observation be verified and collected from a
 * source and access that already exist, independently of whether any factor rule or model mapping is approved.
 * It is not a readiness claim and not a permission to vote.
 */
const FINAL_REQUIREMENTS = Object.freeze({
  F1: { final_role: "direction_candidate", state: "REQUIRED", collection_permitted: true, blocked_by: ["G6 source terms (Cboe storage/reuse wording)", "G7 publication clock and vintage"], next_action: "verify and keep collecting input:vix; record the Cboe terms and the publication clock beside it; no rule approval is needed to hold the observation" },
  F2: { final_role: "direction_candidate", state: "REQUIRED", collection_permitted: true, blocked_by: ["G7 publication clock and vintage"], next_action: "input:front is complete for the window; record the H.15 publication clock and the ALFRED vintage row" },
  F3: { final_role: "direction_counted_once", state: "REQUIRED", collection_permitted: true, blocked_by: ["G5 the 54 missing/stale spread sessions", "G7 publication clock", "G8 German leg convention (Bundesbank ZAR 2.0-year against the DGS2 CMT basis)"], next_action: "collect the missing spread dates once for F3 and F19; 33 of the 35 tail sessions can be computed from the stored US and German legs; no second series is requested" },
  F4: { final_role: "direction_candidate", state: "REQUIRED", collection_permitted: true, blocked_by: ["G7 publication clock and vintage"], next_action: "input:real is complete for the window; record the Treasury real-yield clock and vintage" },
  F5: { final_role: "direction_candidate", state: "REQUIRED", collection_permitted: true, blocked_by: ["G5 the 142 missing/stale broad sessions", "G7 publication clock and vintage"], next_action: "collect input:broad (DTWEXBGS as a broad dollar index, explicitly not DXY per CH-F5); 33 of the 35 tail sessions come from the stored series and the 107 stale sessions stay stale under the H.10 weekly cadence" },
  F6: { final_role: "direction_candidate", state: "REQUIRED", collection_permitted: true, blocked_by: ["G6 OANDA terms for storage and reuse", "G7 vintage"], next_action: "input:gold under amendment H1-A03 (OANDA XAU/USD one-hour proxy, NOT ACCEPTED as gold); collect the 7 venue-closure sessions only if a bar exists at the cutoff, else record the absence" },
  F7: { final_role: "direction_candidate_no_source", state: "REQUIRED_SOURCE_OWNER_DECISION", collection_permitted: false, blocked_by: ["owner_consensus_rights (licensed pre-release consensus with an as-of time)", "G8 research_binding (standardisation scale)"], next_action: "owner: authorise or refuse a licensed historical consensus archive; keep the five requirement observations open; the factor stays absent, not zero" },
  F8: { final_role: "direction_archive_staged", state: "REQUIRED_SOURCE_OWNER_DECISION", collection_permitted: true, blocked_by: ["G8 research_binding (OJ-2 labelling extractor is a development assumption)"], next_action: "the 23-statement FOMC archive with release clocks is staged; the extractor and prior comparator are a research question; the archive itself needs no new collection" },
  F9: { final_role: "read_through_F1", state: "NO_SEPARATE_OBSERVATION", collection_permitted: false, blocked_by: ["G10 owner_model_approval (A-15)"], next_action: "read inside F1's VIX mechanisms; no independent series and no separate collection" },
  F10: { final_role: "direction_candidate_quarantined", state: "REQUIRED_SOURCE_OWNER_DECISION", collection_permitted: false, blocked_by: ["G6 equity instrument decision (QQQ official close or a separately registered NDX series)", "G2 input:qqq stays quarantined"], next_action: "keep input:qqq quarantined; no proxy (NAS100, NQ futures, broker quote) may be substituted; no collection under the unresolved instrument" },
  F11: { final_role: "direction_candidate", state: "REQUIRED_SOURCE_OWNER_DECISION", collection_permitted: false, blocked_by: ["G6 source access: the official DXY path is not licensed", "G8 research_binding"], next_action: "the declared candidate is the official DXY path; the EUR/USD and USD/JPY mirrors are declared proxies and are not evidence for this factor; collect nothing until the source question is answered" },
  F12: { final_role: "direction_instrument_missing", state: "REQUIRED_SOURCE_OWNER_DECISION", collection_permitted: false, blocked_by: ["G6 same-source DXY intraday path and cutoff quote (no licensed route)", "G10 rule detail (RG-3 thresholds against 'no band, no threshold')"], next_action: "keep the requirement as DXY intraday observations and a cutoff quote; the EUR/USD tape is not substituted; the threshold contradiction is a PA-1 rule question and does not block collection once a DXY path exists" },
  F13: { final_role: "inactive_diagnostic_only", state: "INACTIVE", collection_permitted: false, blocked_by: ["G10 owner_model_approval (withdraw or ratify the 1.0 gate floor)"], next_action: "the row stays inactive; the EUR/USD volatility diagnostics are monitoring-only; no acquisition for a vote or a gate floor" },
  F14: { final_role: "read_through_F1", state: "NO_SEPARATE_OBSERVATION", collection_permitted: false, blocked_by: ["G10 owner_model_approval (transform choice)"], next_action: "no independent series: read through F1's input:vix; do not collect a second VIX observation" },
  F15: { final_role: "read_through_F1_F10_F6", state: "NO_SEPARATE_OBSERVATION", collection_permitted: false, blocked_by: ["G10 owner_model_approval (the composite and its third state are unstarted code)"], next_action: "read through the retained vix, equity and gold mechanisms; the credit coordinate is excluded with F22; no separate observation" },
  F16: { final_role: "direction_candidate_no_source", state: "REQUIRED_SOURCE_OWNER_DECISION", collection_permitted: false, blocked_by: ["G6 source: a funding basis, an option-skew series or timestamped positioning flow is not named or licensed", "G8 research_binding"], next_action: "name a permitted source or record F16 as dropped or as a declared proxy; the CFTC positioning route is conditional and unpermitted; collect nothing under the open source" },
  F17: { final_role: "gate_model_rule", state: "NO_FEED_MODEL_RULE", collection_permitted: false, blocked_by: ["G8 research_binding (A-14 clock mapping and declared criticality)"], next_action: "build the per-source timing, identity and completeness ledger as code; it reads the inputs the other chains already collect and adds no feed" },
  F18: { final_role: "read_through_F2", state: "NO_SEPARATE_OBSERVATION", collection_permitted: false, blocked_by: ["G8 research_binding (3M bill convention)"], next_action: "read through F2's us_2y_yield; the 3M bill leg adds no established information at this horizon and creates no separate observation" },
  F19: { final_role: "direction_candidate", state: "REQUIRED", collection_permitted: true, blocked_by: ["G5 the 54 missing/stale spread sessions", "G7 publication clock", "G8 foreign panel scope"], next_action: "read the one input:spread observation shared with F3; no separate collection" },
  F20: { final_role: "read_through_F4", state: "NO_SEPARATE_OBSERVATION", collection_permitted: false, blocked_by: ["G10 owner_model_approval (conditional 5Y addition)"], next_action: "read through F4's input:real; the optional 5Y leg is a conditional addition, not an acquisition default" },
  F21: { final_role: "excluded_by_research", state: "EXCLUDED", collection_permitted: false, blocked_by: ["G9 research_binding (slope-only or term-premium role and the ACM vintage)"], next_action: "excluded from the book: the slope is its two legs, which F2 and F4 already read, and a term premium cannot be backdated with full-sample estimates; nothing is collected under the exclusion" },
  F22: { final_role: "excluded_by_research", state: "EXCLUDED", collection_permitted: false, blocked_by: ["owner written permission for storage and derived reuse (BT-109)", "G8 index composition version"], next_action: "excluded from the book on the adjudication's sign-unresolved finding; no value is stored while the entitlement is open; a permission request is drafted, not sent" },
  F23: { final_role: "calendar_context", state: "REQUIRED_CONTEXT", collection_permitted: true, blocked_by: ["V2 owner: apply CAL-RULE-2 to the H1 calendar contract (max_age_hours 24)"], next_action: "stage calendar.json from the D1 pre-cutoff archive under CAL-RULE-2; 472 sessions verified, 49 unknown; the window is context beside the call and never a vote" },
  F24: { final_role: "calendar_context", state: "REQUIRED_CONTEXT", collection_permitted: true, blocked_by: ["V2 owner: apply CAL-RULE-2 to the H1 calendar contract (max_age_hours 24)"], next_action: "read the same calendar.json as F23 with an explicit unknown state; no zero or infinity fill; the distance tie-break is a PA-1 rule detail" },
  F25: { final_role: "direction_candidate_no_source", state: "REQUIRED_SOURCE_OWNER_DECISION", collection_permitted: false, blocked_by: ["owner_consensus_rights (pre-release consensus archive and first-print archive)", "G8 research_binding (component, unit, period mapping)"], next_action: "same missing archive as F7 and not a second dataset; keep first print distinct from a restatement; the factor stays absent, not zero" },
});

const WHAT_THIS_DOES_NOT_ESTABLISH = Object.freeze([
  "It approves no factor rule, no definition and no model mapping: approved_model_mappings is 0, every rulebook row stays unapproved and PA-1 is unsigned (G10 is pending_not_signed).",
  "It is not a readiness claim: 0 of 25 factors are ready, the published reader stays NO_APPROVED_READER and a collected observation may not vote until a rule is approved.",
  "It does not change the collection request: usd-25f-collection-request v1 keeps its fingerprint 4e2239783e8f0ca187d138a1d8440ff802b80fec1ba0538f10934345046c3f9f and its PENDING_MODEL_APPROVAL status.",
  "It does not edit the register, the rulebook or any dataset: it records what the research supports and what the collection lane may verify and collect.",
  "It does not drop a factor because its data is hard to obtain: the seven hard requirements (F6, F7, F10, F11, F12, F16, F25) are retained with their owner decisions named.",
  "It does not turn a proxy into a mapping: F5 stays a labelled broad-dollar proxy, F6 stays NOT ACCEPTED under H1-A03, and the NAS100 quote is never QQQ.",
  "It does not re-open an exclusion the adjudication made: F21 and F22 stay excluded from the book, and F9, F14, F15, F18 and F20 carry no independent observation.",
]);

const DIFFICULT_BUT_RETAINED = Object.freeze([
  { factor_id: "F6", why_retained: "a declared candidate source exists under amendment H1-A03; the 7 gaps are venue closures, not a reason to drop the factor", owner_decision: "G6 OANDA terms" },
  { factor_id: "F7", why_retained: "the adjudication supports the surprise definition; only the licensed archive is missing", owner_decision: "owner_consensus_rights" },
  { factor_id: "F10", why_retained: "a price exists and the instrument identity is the open question, not the availability", owner_decision: "BT-103 equity source" },
  { factor_id: "F11", why_retained: "the declared candidate is the official DXY path; the mirrors already collected are proxies, not a replacement", owner_decision: "G6 source access" },
  { factor_id: "F12", why_retained: "the candidate state survives the adjudication; the same-source DXY intraday path is simply not held", owner_decision: "G6 licensed route" },
  { factor_id: "F16", why_retained: "the research names a candidate class (funding basis, skew or positioning flow); no source is named yet", owner_decision: "G6 / BT-112" },
  { factor_id: "F25", why_retained: "a sound surprise definition survives and it is not a second dataset", owner_decision: "owner_consensus_rights" },
]);

const tally = (rows, key) => {
  const out = {};
  for (const row of rows) {
    const value = typeof key === "function" ? key(row) : row[key];
    out[value] = (out[value] || 0) + 1;
  }
  return out;
};

/** Build the final requirements record from the committed sources. */
function buildFinalRequirements(input) {
  const { integration, request, rulebook, contract, catalog, resolutionText, sourceTexts, readPromptLines } = input;

  const chains = Array.isArray(catalog.factor_chains) ? catalog.factor_chains : Object.values(catalog.factor_chains || {});
  const chainIndex = new Map(chains.map((chain, index) => [chain.factor_id, { chain, index }]));
  const rulebookRows = new Map((rulebook.rows || []).map((row) => [row.id, row]));
  const contractRows = new Map((contract.factors || []).map((row) => [row.id, row]));
  const resolutionLines = resolutionText.split(/\r?\n/);

  const factors = integration.factors.map((row) => {
    const plan = FINAL_REQUIREMENTS[row.factor_id];
    const library = chainIndex.get(row.chain_id) || null;
    const slug = library ? library.chain.slug : null;
    const promptPath = slug ? `${DOC.promptDir}/${slug}/03-adjudication-prompt.md` : null;
    const promptLines = promptPath && readPromptLines ? readPromptLines(promptPath) : null;
    const promptLine = promptLines ? promptLines.findIndex((line) => line.includes(`**${row.chain_id}**`)) + 1 : 0;
    const resolution = ROLE_RESOLUTIONS[row.factor_id] || null;
    const rbRow = rulebookRows.get(row.chain_id);
    const ctRow = contractRows.get(row.chain_id);
    const evidence = row.collection.evidence_v8 || {};
    const requirementPassage = resolutionLines[(row.requirement.resolution_line || 0) - 1] || null;
    return {
      factor_id: row.factor_id,
      name: row.name,
      chain_id: row.chain_id,
      roles: {
        research_library: library
          ? {
              role: library.chain.factor_role,
              factor_group: library.chain.factor_group,
              source: { path: DOC.catalog, pointer: `factor_chains[${library.index}].factor_role` },
              prompt:
                promptLine > 0
                  ? { path: promptPath, line: promptLine, text: promptLines[promptLine - 1].trim() }
                  : null,
            }
          : null,
        adjudication: row.book_role,
        request: row.request_role,
        rulebook_v1: rbRow ? rbRow.role : null,
        contract: ctRow ? ctRow.role : null,
      },
      role_agrees_with_adjudication: row.role_agrees,
      reconciled_role: resolution ? resolution.reconciled_role : row.request_role,
      role_resolution: resolution
        ? { state: "resolved_from_research", resolution: resolution.resolution, requirement_effect: resolution.requirement_effect }
        : { state: "agreed", resolution: null, requirement_effect: "none: every later record uses the same role" },
      requirement: {
        ids: row.requirement_ids,
        register_status: row.requirement_status,
        requirement_row: row.requirement.id,
        resolution_line: row.requirement.resolution_line,
        resolution_passage: requirementPassage ? requirementPassage.trim() : null,
        state: plan.state,
        collection_permitted: plan.collection_permitted,
        blocked_by: plan.blocked_by,
        next_action: plan.next_action,
      },
      observations: row.collection.observation_ids.slice(),
      model_inputs_read: (row.inputs_read || []).slice(),
      shared: row.shared
        ? { with_factors: row.shared.with_factors, observation_ids: row.shared.observation_ids, model_inputs: row.shared.model_inputs }
        : null,
      definition_state: row.definition.state,
      adjudication: {
        path: row.adjudication.path,
        line: row.adjudication.line,
        passage: row.adjudication.passage,
        disposition: row.adjudication.disposition,
        verdict: row.adjudication.verdict,
        reason: row.adjudication.reason,
      },
      data_state: {
        v8_eligible_sessions: evidence.eligible_sessions == null ? null : evidence.eligible_sessions,
        v8_missing_sessions: evidence.missing_sessions == null ? null : evidence.missing_sessions,
        reason_codes: evidence.reason_codes || [],
        source_ids: evidence.source_ids || [],
        source_access_state: evidence.source_access_state || null,
      },
      factor_ready: false,
      approved: false,
    };
  });

  const observations = (request.observations || []).map((obs) => {
    const readers = (obs.required_by_factors || []).slice();
    const permitted = readers.some((id) => (FINAL_REQUIREMENTS[id] || {}).collection_permitted === true);
    const states = [...new Set(readers.map((id) => (FINAL_REQUIREMENTS[id] || {}).state).filter(Boolean))];
    return {
      id: obs.id,
      kind: obs.kind,
      label: obs.label,
      source: obs.source,
      instrument: obs.instrument,
      transform: obs.transform,
      required_by_factors: readers,
      shared: readers.length > 1,
      v8_missing_sessions: obs.v8_missing_sessions,
      requirement_states: states,
      collection_permitted: permitted,
    };
  });

  const exclusions = factors
    .filter((row) => ["EXCLUDED", "INACTIVE", "NO_SEPARATE_OBSERVATION"].includes(row.requirement.state))
    .map((row) => ({
      factor_id: row.factor_id,
      state: row.requirement.state,
      reconciled_role: row.reconciled_role,
      definition_state: row.definition_state,
      why: row.adjudication.reason,
      observations: row.observations,
      still_open: row.requirement.blocked_by,
    }));

  const counts = {
    factors: factors.length,
    role_agreed: factors.filter((row) => row.role_resolution.state === "agreed").length,
    role_resolved_from_research: factors.filter((row) => row.role_resolution.state === "resolved_from_research").length,
    requirement_states: tally(factors, (row) => row.requirement.state),
    collection_permitted_factors: factors.filter((row) => row.requirement.collection_permitted).length,
    collection_owner_decision_factors: factors.filter((row) => row.requirement.state === "REQUIRED_SOURCE_OWNER_DECISION").length,
    observations: observations.length,
    observations_shared: observations.filter((obs) => obs.shared).length,
    observations_collection_permitted: observations.filter((obs) => obs.collection_permitted).length,
    exclusions_preserved: exclusions.length,
    difficult_but_retained: DIFFICULT_BUT_RETAINED.length,
    model_inputs_distinct: (integration.shared_sources.model_inputs || []).length,
    model_inputs_shared: (integration.shared_sources.model_inputs || []).filter((row) => row.shared).length,
    approved_model_mappings: 0,
    approved_definitions: 0,
  };

  return {
    schema_version: SCHEMA,
    as_of: AS_OF,
    research_only: true,
    authority: AUTHORITY,
    request: {
      id: request.request_id,
      version: request.version,
      request_sha256: request.request_sha256,
      status: request.status,
      changed: false,
    },
    approved_model_mappings: 0,
    source_hashes: Object.fromEntries(
      Object.entries(sourceTexts)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([file, text]) => [file, sha256(text)])
    ),
    role_reconciliation: {
      note:
        "the request role is the rulebook's label; the adjudication role is the 2026-11-04 treatment; the research-library role is the registration the chain was researched under. Where they differ the disagreement is resolved from the research and the resolution is recorded with its source.",
      resolved: factors
        .filter((row) => row.role_resolution.state === "resolved_from_research")
        .map((row) => ({
          factor_id: row.factor_id,
          research_library_role: row.roles.research_library ? row.roles.research_library.role : null,
          adjudication_role: row.roles.adjudication,
          request_role: row.roles.request,
          rulebook_v1_role: row.roles.rulebook_v1,
          reconciled_role: row.reconciled_role,
          resolution: row.role_resolution.resolution,
          requirement_effect: row.role_resolution.requirement_effect,
          evidence: {
            research_library: row.roles.research_library,
            adjudication: { path: row.adjudication.path, line: row.adjudication.line, passage: row.adjudication.passage },
            requirement_row: {
              id: row.requirement.requirement_row,
              line: row.requirement.resolution_line,
              passage: row.requirement.resolution_passage,
            },
          },
        })),
      factors: factors.map((row) => ({
        factor_id: row.factor_id,
        roles: row.roles,
        reconciled_role: row.reconciled_role,
        role_resolution: row.role_resolution.state,
      })),
    },
    factors,
    observations,
    shared_inputs: integration.shared_sources,
    exclusions_preserved: exclusions,
    not_excluded_for_difficulty: DIFFICULT_BUT_RETAINED,
    counts,
    what_this_does_not_establish: WHAT_THIS_DOES_NOT_ESTABLISH,
  };
}

/**
 * The owner instruction that separates source verification and collection from model approval. It records an
 * instruction already given; it approves no rule, signs no PA-1 and changes no reviewed value.
 */
function buildCollectionAuthorisation({ requirementsText, request, counts }) {
  const requirementsSha = sha256(requirementsText);
  return {
    schema_version: AUTH_SCHEMA,
    research_only: true,
    instruction: {
      attribution: "OWNER_INSTRUCTION",
      recorded_at: AS_OF,
      recorded_in:
        "the owner's direction in the working session of 2026-12-21, relayed to this repository; not a review outcome, not an Astra confirmation and not a source approval",
      text: "Separate source verification and collection from model approval. Pending model approval must not block independent, permitted data gathering.",
      what_was_asked_for:
        "the finalised 25-factor data requirements, issued through the coordination system, with verification and collection permitted wherever a source and an access already exist",
    },
    binding: {
      requirements_record: "data/usd-layer1-inputs/usd-25f-final-requirements-v1.json",
      requirements_sha256: requirementsSha,
      request: DOC.request,
      request_sha256: request.request_sha256,
      request_status_stays: request.status,
      factor_count: counts.factors,
      collection_permitted_factors: counts.collection_permitted_factors,
      observations: counts.observations,
      observations_collection_permitted: counts.observations_collection_permitted,
    },
    grants: {
      source_verification_authorised: {
        authorised: true,
        plain_english:
          "a permitted source may be read to verify identity, publication clock, vintage and coverage for any finalised observation",
        basis: "the 2026-12-21 owner instruction; existing access only",
      },
      collection_authorised: {
        authorised: true,
        plain_english:
          "the finalised observations whose source and access already exist may be collected into research-only private storage under the existing terms",
        basis: "the 2026-12-21 owner instruction: pending model approval does not block independent permitted data gathering",
        scope: "the observations this record binds; F21 and F22 are excluded by the adjudication and are not collected",
      },
      revalidation_authorised: {
        authorised: true,
        plain_english:
          "a collected package may be re-validated against the declared requirements, including CAL-RULE-2 for the calendar input once the H1 contract carries it",
        basis: "the same instruction, limited to validation; no engine run is authorised",
      },
    },
    conditions: [
      "research only: raw values stay private engine-input evidence and are not republished; the redistribution lane stays UNRESOLVED_PER_SOURCE",
      "existing access only: no purchase, subscription, trial, credit spend, new account or provider enquiry is authorised by this record",
      "per-source terms still apply: an observation is collected only where its source's terms permit storage for research use, and a rights lane stays open until its clause is quoted",
      "no proxy is substituted for a declared instrument: input:qqq stays quarantined, the EUR/USD tape is not F12's DXY range and the NAS100 quote is never QQQ",
      "missing is not zero: an absent or unverified observation is recorded as such and is never filled, defaulted or carried forward",
      "collection is not readiness: 0 of 25 factors become ready, the reader stays NO_APPROVED_READER and no collected observation may vote",
    ],
    does_not_authorise: [
      "approving any factor rule, definition or model mapping: approved_model_mappings stays 0",
      "signing PA-1 or promoting the frozen experimental rulebook v1 or the draft v2 rulebook",
      "starting or rerunning an H1 backtest, recomputing a score, a directional call or any trading action",
      "a schema migration, a dataset seal or a change to the published interface: the migration is the Data Gatherer's own applied change and a seal stays a coordinator step",
      "collecting F21 or F22, which the 2026-11-04 adjudication excluded",
      "buying a consensus archive or any other licensed product; that remains an owner decision (BT-108)",
    ],
    reproduces: {
      builder: "node scripts/build_usd_25f_final_requirements.js [--check]",
      bound_to:
        "the authorisation carries the sha256 of the requirements record it binds; if that record changes, this record must be rebuilt",
    },
  };
}

module.exports = {
  SCHEMA,
  AUTH_SCHEMA,
  AS_OF,
  AUTHORITY,
  DOC,
  ROLE_RESOLUTIONS,
  FINAL_REQUIREMENTS,
  DIFFICULT_BUT_RETAINED,
  WHAT_THIS_DOES_NOT_ESTABLISH,
  tally,
  buildFinalRequirements,
  buildCollectionAuthorisation,
  sha256,
};
