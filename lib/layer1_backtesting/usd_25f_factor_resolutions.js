/**
 * The ten unmapped 25-factor targets, resolved from the completed research mapping.
 *
 * The Phase 4 research (`36_PHASE4_DECISION_READY_TEN_UNMAPPED_20261221.md`) traced F7, F8, F9, F12, F13, F16,
 * F17, F21, F22 and F25 to the 2026-11-04 adjudication and the frozen rulebook, and named for each one the
 * smallest decision left. This module turns those ten into recorded dispositions and finalises the collection
 * requirements around them: a factor whose definition and source are settled from evidence is not left waiting
 * on a model approval, and a factor that needs an owner right, account or payment says so in one line.
 *
 * Nothing here approves a rule, signs a PA-1, changes a request fingerprint or collects anything. Definitions and
 * sources are resolved; model approval stays separate and open.
 *
 * Research only. Pure data and a join; no network, no storage write.
 */
"use strict";

const { DOC: AMENDMENT_DOC } = require("./usd_25f_calendar_contract_amendment");

const SCHEMA = "usd-l1-25f-factor-resolutions-v1";
const AS_OF = "2026-12-22";
const AUTHORITY = "definitions_and_sources_resolved_no_rule_approved_no_pa1_signed";

const DOC = Object.freeze({
  research: AMENDMENT_DOC.research,
  requirements: "data/usd-layer1-inputs/usd-25f-final-requirements-v1.json",
  authorisation: "data/usd-layer1-inputs/usd-25f-collection-authorisation-v1.json",
  dispatch: "data/usd-layer1-inputs/usd-25f-collection-dispatch-v1.json",
  request: "data/usd-layer1-inputs/usd-25f-collection-request-v1.json",
  rulebookV1: "config/usd_l1_factor_rulebook_v1.json",
  contract: "data/usd-layer1-inputs/contract-v1.json",
  adjudication: "backtester/lib/usd_layer1_backtester/adjudication_review.js",
  f8Archive: "data/usd-layer1-backtester/f8-fomc-statements-v1.json",
  spec: "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/03_CONFIRMED_SPECIFICATION.md",
  board: "data/backtest-engine-board/register.json",
});

/**
 * The dispositions. `state` is one of:
 *   resolved_no_collection        definition settled; no observation to collect
 *   resolved_source_staged        definition settled and the source is already staged; nothing to collect
 *   resolved_inactive             the row stays inactive; no obligation and no acquisition
 *   resolved_excluded             excluded from the book; nothing is collected under the exclusion
 *   owner_rights_required         needs a licence, written permission or a payment - owner only
 *   owner_source_required         the source itself is a strategy decision - owner only
 *   instrument_resolved_source_open  the instrument is settled; the admissible source is the owner's
 */
const RESOLUTIONS = Object.freeze({
  F7: Object.freeze({
    chain_id: "live.f7-economic-surprise",
    od: "OD-1",
    state: "owner_rights_required",
    definition:
      "surprise = first actual minus the genuine pre-release consensus, from an official release calendar with consensus and first print staged before the cutoff; the opaque usd_signal is excluded and the standardisation scale stays undefined",
    source:
      "no licensed pre-release consensus archive with an as-of timestamp exists for the window; the paid subscription in use carries no as-of consensus and no schedule vintage",
    collection: "not_permitted",
    rulebook_role: "event_missing",
    next_action:
      "owner: authorise or refuse a licensed historical consensus archive with an as-of timestamp; F7 and F25 share the one archive, the factor stays absent and band 5 stays unreachable",
    owner: "Owner (consensus rights)",
    evidence: Object.freeze([DOC.research, DOC.adjudication, DOC.rulebookV1, DOC.contract]),
  }),
  F8: Object.freeze({
    chain_id: "live.f8-fed-bias",
    od: "OD-2",
    state: "resolved_source_staged",
    definition:
      "a versioned Fed-bias label read from the official FOMC statement archive under a recorded extractor with a prior comparator; a morning with no statement before its cutoff books the signal absent, not neutral (OJ-2), and the label is report-only until its rule is ratified",
    source:
      "the 23-statement FOMC archive (2024-01-31 to 2026-10-28) is already staged at data/usd-layer1-backtester/f8-fomc-statements-v1.json; no acquisition is needed",
    collection: "already_staged",
    rulebook_role: "direction",
    next_action:
      "no collection: ratify or replace the labelling rule, prior comparator and model boundary (A-04) at PA-1; the archive does not ratify the rule and the factor has no vote until it does",
    owner: "Coordinator / Owner (model rule only)",
    evidence: Object.freeze([DOC.research, DOC.f8Archive, DOC.adjudication, DOC.rulebookV1]),
  }),
  F9: Object.freeze({
    chain_id: "live.f9-dollar-smile",
    od: "OD-3",
    state: "resolved_no_collection",
    definition:
      "no independent series and no vote of its own: the smile is read inside F1's VIX coordinates (vix_level, vix_d5_chg); a deterministic smile built from the VIX level adds no raw information conditional on its own inputs",
    source: "the VIX inputs F1 already collects; no separate collection and no new feed",
    collection: "no_separate_observation",
    rulebook_role: "counted_elsewhere",
    next_action:
      "read through F1; if a separate rule is ever wanted the coordinator names its membership, signs and coefficients (A-15) - that is a model rule, not a collection",
    owner: "Coordinator",
    evidence: Object.freeze([DOC.research, DOC.adjudication, DOC.rulebookV1]),
  }),
  F12: Object.freeze({
    chain_id: "fx.usd-overnight-range-position",
    od: "OD-4",
    state: "instrument_resolved_source_open",
    definition:
      "the USD overnight range position over the session window from a same-source intraday dollar path and a cutoff quote: position = (C - min low) / (max high - min low); a EUR/USD-only range is a different instrument and is not adopted under the dollar's name",
    source:
      "the admissible instrument is the dollar index intraday path, not the EUR/USD tape the v2 draft names; no licensed official DXY route exists and the broker DXY.cash tape is a labelled proxy",
    collection: "not_permitted",
    rulebook_role: "direction",
    next_action:
      "owner: record whether the broker DXY.cash intraday path may serve F12 (and F11) or name a licensed route; the 0.70/0.30 and 10-pip thresholds stay a PA-1 model question and do not block collection once an admissible path is recorded",
    owner: "Strategy owner",
    evidence: Object.freeze([DOC.research, DOC.adjudication, DOC.rulebookV1, DOC.contract]),
  }),
  F13: Object.freeze({
    chain_id: "fx.usd-session-volatility-regime",
    od: "OD-5",
    state: "resolved_inactive",
    definition:
      "the row stays inactive: no signals, no vote, no gate floor and no obligation on this model; dispersion evidence is not evidence of superior no-call decisions for the exact session",
    source: "no acquisition: the two EUR/USD volatility diagnostics stay monitoring-only until a signal is attached to the row in a later version",
    collection: "not_permitted",
    rulebook_role: "inactive",
    next_action:
      "confirm inactive status and ratify or withdraw the 1.0 gate floor at PA-1 (A-13); the print-frequency question is feasibility, not a purchase",
    owner: "Owner (model definition)",
    evidence: Object.freeze([DOC.research, DOC.adjudication, DOC.rulebookV1]),
  }),
  F16: Object.freeze({
    chain_id: "risk.usd-safe-haven-demand",
    od: "OD-6",
    state: "owner_source_required",
    definition:
      "the research candidate is a funding basis, an option-skew series or timestamped positioning flow, none of which is held; the rulebook's gold/JPY/CHF composite is a declared-proxy set and no proxy may vote until an approved amendment exists",
    source:
      "no positioning, skew or flow source is named, licensed or accessed; the CFTC route is conditional and unpermitted and the OANDA gold leg approved for F6 is not an approved safe-haven source",
    collection: "not_permitted",
    rulebook_role: "direction",
    next_action:
      "owner: name a positioning, skew or flow source and its access terms, or record F16 as dropped for this cycle or as a declared proxy needing an amendment (A-05, Q-12, BT-112)",
    owner: "Owner / Data Gatherer",
    evidence: Object.freeze([DOC.research, DOC.adjudication, DOC.rulebookV1, DOC.contract]),
  }),
  F17: Object.freeze({
    chain_id: "data.quality-gate-for-abstention",
    od: "OD-7",
    state: "resolved_no_collection",
    definition:
      "a non-voting gate on the per-source timing, identity and completeness ledger with declared model criticality; it reads the inputs the other chains already collect and adds no feed; it fails closed when its diagnostics are missing",
    source:
      "code, not a source: the four independent session-status fields (input completeness, input verification, decision status, label availability) are already spec and no field implies another",
    collection: "no_feed_model_rule",
    rulebook_role: "gate",
    next_action:
      "the ledger is built as code (lib/layer1_backtesting/usd_25f_quality_ledger.js); confirm the seven-clock to F17 state mapping (A-14) and the declared criticality at PA-1; this is not a source-rights question",
    implementation: "lib/layer1_backtesting/usd_25f_quality_ledger.js#ledgerSummary (reads the validator cells; no feed)",
    owner: "Coordinator / Owner (model)",
    evidence: Object.freeze([DOC.research, DOC.adjudication, DOC.spec, DOC.rulebookV1]),
  }),
  F21: Object.freeze({
    chain_id: "rates.term-premium-and-curve",
    od: "OD-8",
    state: "resolved_excluded",
    definition:
      "excluded in rulebook v1 and in the v2 draft: the slope is its own two legs, which F2 and F4 already read, and a term-premium model cannot be backdated with full-sample estimates; nothing is collected under the exclusion",
    source:
      "the NY Fed ACM premium is re-estimated monthly with no release clock; the ten-observation identity read stands and no premium is stored as a factor input",
    collection: "not_permitted",
    rulebook_role: "excluded",
    next_action:
      "reopening the role (slope-only or a term-premium component) and the admissible ACM vintage are an owner model decision (G9); until then nothing is stored",
    owner: "Owner / coordinator",
    evidence: Object.freeze([DOC.research, DOC.adjudication, DOC.rulebookV1, DOC.contract]),
  }),
  F22: Object.freeze({
    chain_id: "rates.credit-spread-delta",
    od: "OD-9",
    state: "resolved_excluded",
    definition:
      "excluded on the adjudication's sign-unresolved finding: the series is present at the cutoff but the sign is unresolved and no coefficient is pre-registered; the treatment is an exclusion, not a data gap",
    source:
      "ICE BofA HY OAS (BAMLH0A0HYM2) is internal-use only with written permission required for storage; no value is stored while the entitlement is open",
    collection: "not_permitted",
    rulebook_role: "excluded",
    next_action:
      "owner: keep F22 excluded, or obtain written permission for storage and derived reuse with a quoted storage clause and the index composition version (BT-109); an approved route would not by itself ratify a role",
    owner: "Owner",
    evidence: Object.freeze([DOC.research, DOC.adjudication, DOC.rulebookV1, DOC.contract]),
  }),
  F25: Object.freeze({
    chain_id: "macro.release-surprise-at-first-print",
    od: "OD-10",
    state: "owner_rights_required",
    definition:
      "surprise = first actual minus the prior consensus at first print, with revision news kept separate and standardisation unresolved; F25 is not a second dataset and shares F7's archive",
    source:
      "the same missing licensed pre-release consensus archive as F7; consensus is null on all 46 stored releases and no purchase is authorised",
    collection: "not_permitted",
    rulebook_role: "event_missing",
    next_action:
      "owner: the one answer to OD-1 answers OD-10; after an archive exists the coordinator confirms the component, unit and period mapping; the factor stays absent, not zero",
    owner: "Owner (consensus rights) / Research owner",
    evidence: Object.freeze([DOC.research, DOC.adjudication, DOC.rulebookV1, DOC.contract]),
  }),
});

/**
 * The finalised collection requirements, stated once: the ten collection-permitted factors and what each one
 * still waits on. `approval_dependency` is the only question this table answers - whether an observation that
 * the authorisation already permits to be collected is waiting on a model approval it does not need.
 */
const COLLECTION_REQUIREMENTS_FINAL = Object.freeze([
  { factor_id: "F1", input: "input:vix", approval_dependency: "none", waits_on: "DQ-02 clock row; Cboe storage/reuse wording (DQ-01)" },
  { factor_id: "F2", input: "input:front", approval_dependency: "none", waits_on: "DQ-02 publication clock and vintage" },
  { factor_id: "F3", input: "input:spread", approval_dependency: "none", waits_on: "DQ-04 the missing/stale spread dates; DQ-02 clock row" },
  { factor_id: "F4", input: "input:real", approval_dependency: "none", waits_on: "DQ-02 publication clock and vintage" },
  { factor_id: "F5", input: "input:broad", approval_dependency: "none", waits_on: "DQ-04 the missing/stale broad dates; DQ-02 clock row" },
  { factor_id: "F6", input: "input:gold", approval_dependency: "none", waits_on: "DQ-04 the 7 venue-closure sessions; OANDA terms (DQ-01)" },
  { factor_id: "F19", input: "input:spread", approval_dependency: "none", waits_on: "shared with F3, collected once" },
  { factor_id: "F8", input: "input:fed_text", approval_dependency: "none", waits_on: "nothing to collect: the 23-statement archive is staged; the labelling rule is a model decision" },
  { factor_id: "F23", input: "input:calendar", approval_dependency: "none", waits_on: "DQ-07 the calendar package from the D1 archive under H1-A04 (blocker removed)" },
  { factor_id: "F24", input: "input:calendar", approval_dependency: "none", waits_on: "shared with F23, read once" },
]);

/**
 * The three requirement rows the resolution changes against `usd-25f-final-requirements-v1.json`:
 *   F8  was REQUIRED_SOURCE_OWNER_DECISION; the source is staged, so no owner source decision is outstanding
 *   F23 / F24  carried "V2 owner: apply CAL-RULE-2 to the H1 calendar contract" as their blocker; H1-A04 clears it
 * Nothing else in the 25 rows moves, and no factor becomes approved or ready.
 */
const REQUIREMENT_CHANGES = Object.freeze({
  F8: Object.freeze({
    state: "REQUIRED",
    collection_permitted: true,
    blocked_by: Object.freeze(["G10 model binding: OJ-2 labelling extractor and A-04 prior comparator"]),
    next_action:
      "no new collection: the 23-statement FOMC archive is staged; the labelling rule, prior comparator and model boundary are a model decision at PA-1",
    why: "the source decision the v1 row named is answered by evidence: the archive exists with release clocks and no acquisition is implied",
  }),
  F23: Object.freeze({
    state: "REQUIRED_CONTEXT",
    collection_permitted: true,
    blocked_by: Object.freeze(["DQ-07 the calendar package from the D1 archive under H1-A04 (issued to the Data Gatherer)"]),
    next_action:
      "stage calendar.json from the D1 pre-cutoff archive under CAL-RULE-2; 472 sessions verified, 49 unknown; the window is context beside the call and never a vote",
    why: "H1-A04 replaces calendar.max_age_hours 24 with the schedule-currency requirement, so the contract no longer refuses a correct schedule",
  }),
  F24: Object.freeze({
    state: "REQUIRED_CONTEXT",
    collection_permitted: true,
    blocked_by: Object.freeze(["DQ-07 the calendar package from the D1 archive under H1-A04 (issued to the Data Gatherer)"]),
    next_action:
      "read the same calendar.json as F23 with an explicit unknown state; no zero or infinity fill; the distance tie-break is a PA-1 rule detail",
    why: "shared with F23: one calendar package, read once",
  }),
});

/**
 * Finalise the collection requirements against the v1 record: apply the three changes, keep every other row
 * exactly as v1 states it, and report the counts the summary quotes.
 */
function finaliseRequirements(requirementsV1) {
  const factors = (requirementsV1.factors || []).map((row) => {
    const change = REQUIREMENT_CHANGES[row.factor_id];
    if (!change) return { factor_id: row.factor_id, state: row.requirement.state, collection_permitted: row.requirement.collection_permitted, changed: false };
    return {
      factor_id: row.factor_id,
      state: change.state,
      collection_permitted: change.collection_permitted,
      blocked_by: change.blocked_by.slice(),
      next_action: change.next_action,
      why: change.why,
      was: { state: row.requirement.state, collection_permitted: row.requirement.collection_permitted },
      changed: true,
    };
  });
  const states = {};
  const permitted = [];
  for (const row of factors) {
    states[row.state] = (states[row.state] || 0) + 1;
    if (row.collection_permitted) permitted.push(row.factor_id);
  }
  if (factors.length !== 25) throw new Error(`factor resolutions: the v1 requirements carry ${factors.length} factors, expected 25`);
  if (permitted.length !== 10) throw new Error(`factor resolutions: ${permitted.length} collection-permitted factors, expected 10`);
  return {
    binding: { requirements_v1: DOC.requirements, changed_rows: Object.keys(REQUIREMENT_CHANGES) },
    states,
    collection_permitted_factors: permitted,
    factors,
  };
}

const OWNER_ESCALATIONS = Object.freeze([
  { what: "a licensed historical pre-release consensus archive with an as-of timestamp and a first-print archive (F7, F25)", why: "needs a licence or a payment; the paid subscription in use carries no as-of consensus", owner: "Owner (consensus rights)", task: "DQ-06" },
  { what: "an admissible same-source intraday dollar path for F11 and F12", why: "the official DXY route is not licensed; the broker DXY.cash tape is a labelled proxy and EUR/USD is not the observation", owner: "Strategy owner", task: "DQ-01" },
  { what: "a positioning, skew or flow source for F16, or a decision to drop it for this cycle", why: "no source is named or licensed and no proxy may vote without an amendment", owner: "Owner / Data Gatherer", task: "DQ-01" },
  { what: "written permission for storage and derived reuse of ICE BofA HY OAS (F22)", why: "internal-use only; no value may be stored while the entitlement is open", owner: "Owner", task: "DQ-01" },
  { what: "the F21 role and ACM vintage, if the excluded row is to be reopened", why: "a role change is a model amendment, not a collection decision", owner: "Owner / coordinator", task: "DQ-03" },
]);

module.exports = {
  SCHEMA,
  AS_OF,
  AUTHORITY,
  DOC,
  RESOLUTIONS,
  COLLECTION_REQUIREMENTS_FINAL,
  REQUIREMENT_CHANGES,
  OWNER_ESCALATIONS,
  finaliseRequirements,
};

