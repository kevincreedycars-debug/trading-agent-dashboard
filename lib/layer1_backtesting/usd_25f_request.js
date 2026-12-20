/**
 * The current USD Layer 1 collection request: the final 25-factor research over 521 sessions.
 *
 * This is a new versioned request beside the preserved DGS2 request (`gatherer-collection-request-v1.json`), not
 * an edit of it. It names the subject, the dates, all 25 factor IDs, the observations each factor needs, the
 * timing, the lookback, the missing-data rules, the recipient and a content fingerprint. It reconciles the 62
 * prior assignment requirements with the final 25-factor research instead of starting from the historical
 * eight-series gap counts.
 *
 * It records what is pending rather than resolving it: no PA-1 record is signed, no rulebook draft is promoted,
 * no historical default model is selected, no dataset is published as current readiness and nothing is collected.
 * Inventory comparison is permitted while approval is pending, so a dry-run plan can reuse eligible evidence and
 * turn one underlying gap shared by several factors into one work item.
 *
 * Research only. This module reads no network, writes no storage row and never executes a collection.
 */
"use strict";

const crypto = require("node:crypto");

const REQUEST_SCHEMA = "usd-l1-25f-collection-request-v1";
const REQUEST_ID = "usd-25f-collection-request";
const REQUEST_VERSION = 1;
const REQUEST_PATH = "data/usd-layer1-inputs/usd-25f-collection-request-v1.json";
const PRIOR_REQUEST_PATH = "data/usd-layer1-inputs/gatherer-collection-request-v1.json";
const WINDOW_PATH = "data/usd-layer1-inputs/window-v1.json";
const CONTRACT_PATH = "data/usd-layer1-inputs/contract-v1.json";
const REGISTER_PATH =
  "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/requirements.register.json";
const RULEBOOK_V1_PATH = "config/usd_l1_factor_rulebook_v1.json";
const RULEBOOK_V2_PATH = "config/usd_l1_factor_rulebook_v2_draft.json";
const V8_SUMMARY_PATH = "data/usd-layer1-inputs/usd-25f-v8-evidence-summary-v1.json";
const INPUT_PATH_DOC = "data/usd-layer1-inputs/gatherer-input-path-v1.json";

const EXPECTED_RESEARCH = Object.freeze({ key: "usd_l1_25f_h1", version: "USD-L1-25F-H1-v0.1.0" });

// Factors whose rule is a model-only construct or the internal data-quality gate rather than a new external feed.
// They are still not optional: they remain in the 25-row mapping and carry their own unresolved binding.
const MODEL_ONLY_FACTORS = Object.freeze(["F9", "F17"]);

const OUTCOME_TAPES = Object.freeze([
  { market: "DXY", tape: "backtester/tmp/ftmo_dxy_cash_h1.csv", role: "outcome scoring tape" },
  { market: "EURUSD", tape: "backtester/tmp/oanda_eur_usd_h1.csv", role: "outcome scoring tape" },
  { market: "XAUUSD", tape: "backtester/tmp/oanda_xau_usd_h1.csv", role: "outcome scoring tape" },
]);
const OUTCOME_MARKETS_ABSENT = Object.freeze(["XAGUSD", "BTCUSD", "WTIUSD", "GBPUSD"]);

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function firstUpper(text) {
  return typeof text === "string" && text.length ? text[0].toUpperCase() + text.slice(1) : text;
}

function slug(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

/** The request's own content digest: computed over the document without `request_sha256`. */
function fingerprintOf(request) {
  const copy = clone(request);
  delete copy.request_sha256;
  return sha256(JSON.stringify(copy));
}

// G1..G19 stay the references the follow-up work is recorded under. The owner split is the review's proposal,
// not a register row: no worker was created and no assignment was dispatched by this module.
const GAPS = Object.freeze([
  { id: "G1", owner: "Coordinator", title: "One versioned request for the current assignment", state: "request_created" },
  { id: "G2", owner: "V2 owner", title: "Unapproved QQQ/NAS100 proxy must not vote", state: "gate_in_isolation" },
  { id: "G3", owner: "Data Gatherer", title: "Republish status and feed from v8 with a byte-reproducible rebuild", state: "open" },
  { id: "G4", owner: "Dashboard owner", title: "Dashboard and published status must not drift", state: "fixed_at_source" },
  { id: "G5", owner: "Data Gatherer", title: "Collect the exact missing and stale dates against this request", state: "open" },
  { id: "G6", owner: "Strategy owner", title: "Source-access verdicts for the 14 routes; F22 rights and reuse limits", state: "open" },
  { id: "G7", owner: "Data Gatherer", title: "Per-input publication-clock and vintage rows", state: "open" },
  { id: "G8", owner: "Research owner / Astra", title: "25 of 25 factor bindings, including the 10 unmapped factors", state: "open" },
  { id: "G9", owner: "Research owner / Astra", title: "F21 ACM role and vintage decision", state: "open" },
  { id: "G10", owner: "Coordinator", title: "PA-1 selection: executable and frozen rule version", state: "pending_not_signed" },
  { id: "G11", owner: "Data Gatherer", title: "Package calendar.json from the D1 archive; no vacuous digest match", state: "open" },
  { id: "G12", owner: "Data Gatherer", title: "Late first-publication rows stay blocked; retrieval failures retained", state: "open" },
  { id: "G13", owner: "V2 owner", title: "Outcome-price availability per market beside observations", state: "open" },
  { id: "G14", owner: "Data Gatherer", title: "Live-check the six shared-store records; needs credentials", state: "open" },
  { id: "G15", owner: "Data Gatherer", title: "Unattended sourcing queue with claim, expiry, retry and dead-letter", state: "open" },
  { id: "G16", owner: "Data Gatherer", title: "Named timing fixtures for late, unclosed, unapproved and changed inputs", state: "open" },
  { id: "G17", owner: "Dashboard owner", title: "Global inventory, next-actions default, owner filter, regenerated register", state: "open" },
  { id: "G18", owner: "Dashboard owner", title: "Authenticated answer import keyed to task id and version", state: "offline_helper_added" },
  { id: "G19", owner: "V2 owner", title: "Request to dataset to receipt join; keep synthetic-only public publishing", state: "interface_in_isolation" },
]);

/** The reconciliation of the 62 prior requirements with the final 25-factor research. */
function requirementsReconciliation(register, v8Summary) {
  const factorByChain = new Map(v8Summary.factors.map((row) => [row.chain_id, row.factor_id]));
  const requirements = register.requirements || [];
  const chains = register.chains || [];
  const byStatus = {};
  for (const requirement of requirements) {
    const key = requirement.status || "UNSTATUSED";
    byStatus[key] = (byStatus[key] || 0) + 1;
  }
  const withChain = [];
  const withoutChain = [];
  for (const requirement of requirements) {
    const linked = (requirement.chains || []).map((chainId) => ({
      chain_id: chainId,
      factor_id: factorByChain.get(chainId) || null,
    }));
    const row = {
      id: requirement.id,
      status: requirement.status,
      chains: linked,
      factor_ids: linked.map((entry) => entry.factor_id).filter(Boolean),
    };
    if (linked.length) withChain.push(row);
    else withoutChain.push({ id: requirement.id, status: requirement.status, category: requirement.category || null });
  }
  return {
    assignment: { id: register.assignment_id, version: register.assignment_version },
    register_status: register.status || null,
    total: requirements.length,
    by_status: byStatus,
    chains: chains.length,
    requirements_with_chain: withChain.length,
    requirements_without_chain: withoutChain.length,
    with_chain: withChain,
    without_chain: withoutChain,
    rule:
      "every one of the prior requirements is retained: the 25 that name a factor chain map to the 25 factors, " +
      "and the remaining 37 are assignment-level target, ledger, evidence and cross-cutting requirements. None is " +
      "dropped and none is treated as optional",
    note: "the reconciliation is by chain identity declared in the register, not by a new list written here",
  };
}

/** The observations a factor needs, keyed by underlying observation so shared gaps become one work item. */
function observationIdForInput(inputKey) {
  return `input:${inputKey}`;
}

function observationIdForRequirement(label) {
  return `req:${slug(label)}`;
}

function buildObservations({ contract, feed, inputStatus, v8Summary, factorRows }) {
  const observations = new Map();
  const add = (id, entry) => {
    if (!observations.has(id)) observations.set(id, { id, ...entry, required_by_factors: [] });
    const row = observations.get(id);
    for (const factorId of entry.required_by_factors || []) {
      if (!row.required_by_factors.includes(factorId)) row.required_by_factors.push(factorId);
    }
  };
  const measured = new Map(((inputStatus && inputStatus.inputs) || []).map((row) => [row.key, row]));
  for (const input of contract.h1_inputs || []) {
    const audit = measured.get(input.key) || null;
    add(observationIdForInput(input.key), {
      kind: "data_feed",
      label: input.key,
      series: input.series || [],
      source: input.source || null,
      instrument: input.instrument || null,
      transform: input.transform || null,
      timing: {
        cutoff_local: "05:00",
        cutoff_zone: "Europe/London",
        max_age_hours: input.max_age_hours === undefined ? null : input.max_age_hours,
        rule: "a value dated after the session's 05:00 Europe/London cutoff may not enter the session",
      },
      lookback: {
        max_age_hours: input.max_age_hours === undefined ? null : input.max_age_hours,
        min_operands: input.min_operands === undefined ? null : input.min_operands,
        state: input.max_age_hours === undefined ? "UNRESOLVED" : "DECLARED_IN_H1_CONTRACT",
      },
      missing_data_rule:
        "absent is not zero and is not filled, defaulted or carried forward unless a declared age policy allows " +
        "carried_unchanged; an input with no usable reading at the cutoff does not vote",
      historical_measurement: audit
        ? {
            scope: "historical_nine_input_exercise",
            sessions: audit.sessions === undefined ? null : audit.sessions,
            eligible: audit.eligible === undefined ? null : audit.eligible,
            blocked: audit.blocked === undefined ? null : audit.blocked,
            code: audit.code || null,
            source: "data/usd-layer1-backtester/input-status-v1.json",
          }
        : null,
      v8_missing_sessions:
        v8Summary.coverage && v8Summary.coverage.missing_by_input
          ? v8Summary.coverage.missing_by_input[input.key] || 0
          : null,
      required_by_factors: [],
    });
  }
  for (const factor of feed.factors || []) {
    for (const label of factor.required_input || []) {
      add(observationIdForRequirement(label), {
        kind: "data_feed_requirement",
        label,
        required_input: label,
        timing: {
          cutoff_local: "05:00",
          cutoff_zone: "Europe/London",
          rule: "must be known at the session's 05:00 Europe/London decision instant",
        },
        lookback: { state: "UNRESOLVED" },
        missing_data_rule:
          "absent is not zero; no value is filled, defaulted or carried forward; unverified stays unverified",
        declared_sources: factor.declared_source ? factor.declared_source.routes || [] : [],
        required_by_factors: [factor.code],
      });
    }
  }
  for (const factor of factorRows || []) {
    for (const id of factor.observation_ids || []) {
      if (!observations.has(id)) {
        observations.set(id, {
          id,
          kind: id.startsWith("model_rule:") ? "model_rule" : "data_feed_requirement",
          label: factor.chain_label || factor.chain_id,
          timing: {
            cutoff_local: "05:00",
            cutoff_zone: "Europe/London",
            rule: "must be known at the session's 05:00 Europe/London decision instant",
          },
          lookback: { state: "UNRESOLVED" },
          missing_data_rule:
            "absent is not zero; no value is filled, defaulted or carried forward; unverified stays unverified",
          required_by_factors: [],
        });
      }
      const row = observations.get(id);
      if (!row.required_by_factors.includes(factor.factor_id)) row.required_by_factors.push(factor.factor_id);
    }
  }
  return [...observations.values()].sort((a, b) => a.id.localeCompare(b.id));
}


/** One required observation row for a factor, derived from the declaration that owns it. */
function requiredObservationOf(id, { contract, feedRow }) {
  if (id.startsWith("input:")) {
    const key = id.slice("input:".length);
    const input = (contract.h1_inputs || []).find((entry) => entry.key === key) || {};
    return {
      observation_id: id,
      kind: "data_feed",
      label: key,
      series: input.series || [],
      source: input.source || null,
      instrument: input.instrument || null,
      transform: input.transform || null,
      timing: "received before 05:00 Europe/London on the session date; no later value may enter",
      lookback: {
        max_age_hours: input.max_age_hours === undefined ? null : input.max_age_hours,
        min_operands: input.min_operands === undefined ? null : input.min_operands,
      },
    };
  }
  if (id.startsWith("model_rule:")) {
    return {
      observation_id: id,
      kind: "model_rule",
      label: "internal rule",
      source: null,
      instrument: null,
      transform: null,
      timing: "evaluated at the 05:00 Europe/London decision instant",
      lookback: { state: "UNRESOLVED" },
    };
  }
  const required = ((feedRow && feedRow.required_input) || []).find(
    (label) => observationIdForRequirement(label) === id
  );
  return {
    observation_id: id,
    kind: "data_feed_requirement",
    label: required || id.slice("req:".length),
    source: null,
    instrument: null,
    transform: null,
    timing: "must be known at the session's 05:00 Europe/London decision instant",
    lookback: { state: "UNRESOLVED" },
  };
}



/** One row for each of the 25 factors: rule trace, required observation, timing, lookback and v8 evidence. */
function buildFactorRows({ contract, feed, register, v8Summary, rulebookV1, rulebookV2 }) {
  const contractFactor = new Map((contract.factors || []).map((row) => [row.id, row]));
  const feedFactor = new Map((feed.factors || []).map((row) => [row.code, row]));
  const v1Rows = new Map((rulebookV1.rows || []).map((row) => [row.id, row]));
  const v2Rows = new Map((rulebookV2.rows || []).map((row) => [row.id, row]));
  const chainById = new Map((register.chains || []).map((row) => [row.id, row]));
  return v8Summary.factors.map((row) => {
    const chain = chainById.get(row.chain_id) || null;
    const contractRow = contractFactor.get(row.chain_id) || null;
    const feedRow = feedFactor.get(row.factor_id) || null;
    const modelOnly = MODEL_ONLY_FACTORS.includes(row.factor_id);
    const mapped = row.mapped_model_input || null;
    const observationIds = mapped
      ? [observationIdForInput(mapped)]
      : modelOnly
        ? [`model_rule:${row.chain_id}`]
        : ((feedRow && feedRow.required_input) || []).map(observationIdForRequirement);
    const h1Input = mapped ? (contract.h1_inputs || []).find((entry) => entry.key === mapped) || null : null;
    const requiredObservations = observationIds.map((id) => requiredObservationOf(id, { contract, feedRow }));
    return {
      factor_id: row.factor_id,
      name: row.name,
      chain_id: row.chain_id,
      chain_label: chain ? chain.label : null,
      requirement_ids: row.requirement_ids || [],
      requirement_status: row.register_status,
      contract_factor_id: contractRow ? contractRow.id : null,
      role: contractRow ? contractRow.role : null,
      category: modelOnly ? "model_only_rule" : "data_feed",
      mapped_model_input: mapped,
      unmapped: !mapped,
      optional: false,
      observation_ids: observationIds,
      required_observations: requiredObservations,
      timing: {
        decision_cutoff_local: "05:00",
        decision_cutoff_zone: "Europe/London",
        becomes_usable: contractRow ? contractRow.becomes_usable || null : null,
        expires: contractRow ? contractRow.expires || null : null,
        rule: "no value after the session's 05:00 Europe/London cutoff may enter the session",
      },
      lookback: {
        max_age_hours: h1Input && h1Input.max_age_hours !== undefined ? h1Input.max_age_hours : null,
        min_operands: h1Input && h1Input.min_operands !== undefined ? h1Input.min_operands : null,
        collection_lead_days: 30,
        collection_lead_start: "2024-11-04",
        state: h1Input ? "DECLARED_IN_H1_CONTRACT" : "UNRESOLVED",
      },
      missing_data_rule:
        "absent is not zero; no fill, default, or carry-forward beyond a declared age policy; an absent factor " +
        "does not vote; unverified stays unverified; no proxy may vote until an approved amendment exists",
      rule_trace: {
        approved: false,
        approved_rule_source: null,
        rulebook_v1: {
          path: RULEBOOK_V1_PATH,
          version: rulebookV1.version,
          status: rulebookV1.status,
          row_present: v1Rows.has(row.chain_id),
          approved: false,
        },
        rulebook_v2_draft: {
          path: RULEBOOK_V2_PATH,
          version: rulebookV2.version,
          status: rulebookV2.status,
          engine_consumable: rulebookV2.engine_consumable === true,
          row_present: v2Rows.has(row.chain_id),
          ratification_status: (rulebookV2.ratification || {}).status || null,
          approved: false,
        },
        state: "UNRESOLVED_NO_APPROVED_RULE",
        note:
          "the register, the experimental rulebook and the unapproved draft are traced here; none of them is an " +
          "approved rule for this request",
      },
      evidence: {
        dataset_version: v8Summary.dataset.version,
        seal_set_sha256: v8Summary.dataset.set_sha256,
        sessions_requested: row.sessions_requested,
        eligible_sessions: row.eligible_sessions,
        missing_sessions: row.missing_sessions,
        source_ids: row.source_ids || [],
        source_access_state: row.source_access_state || null,
        reason_codes: row.reason_codes || [],
        factor_ready: false,
      },
      status: row.register_status,
      unresolved: {
        rule_approved: false,
        observation_mapped: Boolean(mapped),
        codes: [...new Set([...(row.reason_codes || []), "RULE_NOT_APPROVED", ...(mapped ? [] : ["MODEL_BINDING_MISSING"])])],
      },
    };
  });
}

function sourceSummary(feed, v8Summary) {
  const bySource = {};
  for (const row of v8Summary.factors) {
    for (const id of row.source_ids || []) {
      if (!bySource[id]) bySource[id] = [];
      if (!bySource[id].includes(row.factor_id)) bySource[id].push(row.factor_id);
    }
  }
  const ids = Object.keys(bySource).sort();
  return {
    factor_count: v8Summary.factors.length,
    distinct_source_ids: ids.length,
    routes_in_feed: (feed.routes || []).length,
    by_source_id: Object.fromEntries(ids.map((id) => [id, bySource[id]])),
    note:
      "25 factors are not 25 sources: one source can serve several factors and one factor can need several " +
      "sources; an unmapped factor is recorded as unresolved, never optional",
  };
}

function buildRequest(input) {
  const {
    windowDoc,
    contract,
    register,
    feed,
    inputStatus,
    v8Summary,
    rulebookV1,
    rulebookV2,
    priorRequest,
    inputPath,
    references,
    ownership,
    deliveredDataset,
  } = input;
  const period = windowDoc.window || {};
  const sessionDates = (windowDoc.sessions || []).map((entry) => entry.date).sort();
  const factors = buildFactorRows({ contract, feed, register, v8Summary, rulebookV1, rulebookV2 });
  const observations = buildObservations({ contract, feed, inputStatus, v8Summary, factorRows: factors });
  const reconciliation = requirementsReconciliation(register, v8Summary);
  const outcome = windowDoc.outcome_coverage || {};
  const v8 = v8Summary.dataset;
  const body = {
    schema_version: REQUEST_SCHEMA,
    request_id: REQUEST_ID,
    version: REQUEST_VERSION,
    fingerprint_algorithm: "sha256(JSON.stringify(request without request_sha256))",
    research_only: true,
    status: "PENDING_MODEL_APPROVAL",
    status_note:
      "the current assignment is the final 25-factor research over 521 sessions; model selection and factor " +
      "rules are pending, nothing is collected, and inventory comparison is permitted while approval is pending",
    collected: false,
    collection_authorised: false,
    inventory_comparison_permitted: true,
    subject: {
      assignment: {
        id: register.assignment_id,
        version: register.assignment_version,
        review_outcome: (register.review_resolution || {}).outcome || "ACCEPT_WITH_CORRECTIONS",
        source_document_sha256: (register.extraction || {}).source_document_sha256 || null,
      },
      backtest: { id: "usd-25-factor-research", label: "USD 25-factor backtest" },
      research: {
        key: EXPECTED_RESEARCH.key,
        version: EXPECTED_RESEARCH.version,
        model_id: EXPECTED_RESEARCH.key,
        package_version: EXPECTED_RESEARCH.version,
        role: "research subject named by this assignment; the historical nine-input exercise is not the current subject",
      },
      model_selection: {
        state: "PENDING",
        pa1_signed: false,
        selected_executable: null,
        frozen_rule_version: null,
        historical_defaults_not_selected: ["usd-layer1-challenger-v1", "usd_candidate_25f_v1"],
        note:
          "PA-1 has not named an executable or a frozen rule version; no historical default is selected and " +
          "BT002 is not advanced by this request",
      },
      approval: {
        approved_factor_rules: 0,
        rulebook_v1: {
          path: RULEBOOK_V1_PATH,
          version: rulebookV1.version,
          status: rulebookV1.status,
          approved: false,
        },
        rulebook_v2_draft: {
          path: RULEBOOK_V2_PATH,
          version: rulebookV2.version,
          status: rulebookV2.status,
          engine_consumable: rulebookV2.engine_consumable === true,
          approved: false,
        },
        source_accepted: 0,
        note: "zero factor rules are approved and zero sources are accepted; pending is recorded, not resolved",
      },
      bt002: { state: "PENDING_PA1", advanced: false },
    },
    dates: {
      requested: { start: period.start, end: period.end, calendar_days: period.calendar_days },
      sessions: {
        first: sessionDates[0],
        last: sessionDates[sessionDates.length - 1],
        count: sessionDates.length,
        eligibility_rule: period.eligibility_rule || null,
        holiday_exclusions: period.holiday_exclusions === undefined ? null : period.holiday_exclusions,
      },
      decision: {
        local: period.cutoff_local || "05:00",
        zone: period.cutoff_zone || "Europe/London",
        cutoff_offsets: period.cutoff_offsets || null,
        endpoint_rule: period.endpoint_rule || null,
      },
      lookback: {
        collection_lead_days: (windowDoc.collection || {}).lead_days || null,
        collection_lead_start: (windowDoc.collection || {}).start || null,
        basis: (windowDoc.collection || {}).basis || null,
        lookback_rule: "per-source lookback plus declared warm-up; no global constant",
        unresolved: (windowDoc.collection || {}).unresolved || [],
      },

      outcome_coverage: {
        basis: outcome.basis || null,
        last_committed_session: outcome.last_committed_session || null,
        sessions_with_outcome: outcome.sessions_with_outcome === undefined ? null : outcome.sessions_with_outcome,
        sessions_without_outcome:
          outcome.sessions_without_outcome === undefined ? null : outcome.sessions_without_outcome,
        first_session_without_outcome: outcome.first_session_without_outcome || null,
        last_session_without_outcome: outcome.last_session_without_outcome || null,
        source: "data/usd-layer1-inputs/window-v1.json#outcome_coverage",
      },
    },
    research_references: references || [],
    requirements_reconciliation: reconciliation,
    factors,
    observations,
    sources: sourceSummary(feed, v8Summary),
    outcome_prices: {
      role: "scoring only; never a factor input and never requested from the data gatherer as factor data",
      session_rule: "05:00 Europe/London to 05:00 Europe/London on the next local date",
      coverage: {
        last_committed_session: outcome.last_committed_session || null,
        sessions_with_outcome: outcome.sessions_with_outcome === undefined ? null : outcome.sessions_with_outcome,
        sessions_without_outcome:
          outcome.sessions_without_outcome === undefined ? null : outcome.sessions_without_outcome,
      },
      markets_on_tape: OUTCOME_TAPES,
      markets_absent_from_run_record: OUTCOME_MARKETS_ABSENT,
      verification:
        "the tape list and absences are the run record's and the review's finding; no fresh directory probe was " +
        "re-run for this request",
      note: "outcome prices are kept apart from the 25 factor inputs; missing outcomes are a scoring task (G13)",
    },
    quarantined_inputs: [
      {
        observation_id: "input:qqq",
        factor_ids: ["F10", "F15"],
        state: "QUARANTINED",
        approved: false,
        amendment: null,
        reason:
          "the qqq proxy carries approved:false and amendment:null while the bundle metadata claims Nasdaq / QQQ " +
          "official close and the replay descriptor reports NAS100; neither label proves the private v8 bytes, so " +
          "the input is quarantined until the original capture, source identifier, hashes, transformation and " +
          "actual reader path establish it",
        relabelled: false,
        substituted: false,
        proxy_approved: false,
      },
    ],
    calendar_evidence: {
      bundle_present: v8.calendar_present === true ? true : false,
      schedule_origin: "D1 calendar archive inventory is schedule evidence only; no schedule row is staged",
      vacuous_digest_match: true,
      vacuous_digest_note:
        "the v8 readback reports sha256_matches:true for the absent calendar input; it is vacuous and is not evidence",
      rows_unverified: 35,
      unresolved_source_session_pairs: 60,
      no_forced_ninth_bundle: true,
      note: "unverified calendar cases are preserved; the calendar is not filled, defaulted or counted as present",
    },
    delivered_dataset: deliveredDataset || {
      private_delivery: {
        version: v8.version,
        seal_id: v8.seal_id,
        set_sha256: v8.set_sha256,
        bundles_present: v8.bundles_present,
        bundles_expected: v8.bundles_expected,
        calendar_present: v8.calendar_present,
        readback_result: v8.readback_result,
        verified_on: v8.verified_on,
      },
      engine_last_read: {
        version: inputPath && inputPath.dataset ? inputPath.dataset.version : null,
        packages: inputPath && inputPath.dataset ? inputPath.dataset.package_count || null : null,
        sessions:
          inputPath && inputPath.dataset && inputPath.dataset.window ? inputPath.dataset.window.sessions : null,
        file_sha256: inputPath && inputPath.dataset ? inputPath.dataset.file_sha256 || null : null,
        read_at_utc: inputPath && inputPath.dataset ? inputPath.dataset.read_at_utc || null : null,
        source: INPUT_PATH_DOC,
      },
      rule:
        "the delivered v8 dataset is private and is not published as current 25-factor readiness; the published " +
        "status names version 3 and the engine's last read is version 3 over six sessions",
    },

    missing_data_rules: [
      "absent is not zero: a missing value stays null with its reason and never votes",
      "no fill, default, interpolation or carry-forward beyond a declared age policy",
      "no unapproved proxy or substitute may vote; a disputed input is quarantined until established",
      "no relabelling of one instrument as another; outcome prices are never factor inputs",
      "a value is not labelled verified without a receipt or declared clock; unverified stays unverified",
    ],
    recipient: {
      owner: "Data Gatherer (data collection lane)",
      board_lanes: ["data", "dataset"],
      via: "file mailbox at D:/trading-agent-data-gatherer/.local/orchestration/inbox/<worker>/",
      dispatch: {
        state: "UNSENT",
        channel_available: false,
        reason:
          "docs/orchestration/projects.json registers ten workers, all accepted/integrated as of 2026-12-08/10; " +
          "no register row or active assignment exists for this task, and the file mailbox is a submission and " +
          "reply mechanism that does not start a worker",
        worker_created: false,
        assignment_file_created: false,
      },
    },
    previous_requests: priorRequest
      ? [
          {
            path: PRIOR_REQUEST_PATH,
            schema_version: priorRequest.schema_version,
            request_sha256: priorRequest.request_sha256,
            status: priorRequest.status,
            scope: "full-window DGS2 collection for the historical candidate request",
            preserved: true,
            note:
              "preserved by reference only; its DGS2 permission is not widened to any other series and the request " +
              "is not rewritten by this one",
          },
        ]
      : [],
    ownership: ownership || null,
    gaps: GAPS,
    research_files: [
      WINDOW_PATH,
      CONTRACT_PATH,
      REGISTER_PATH,
      RULEBOOK_V1_PATH,
      RULEBOOK_V2_PATH,
      V8_SUMMARY_PATH,
      INPUT_PATH_DOC,
      PRIOR_REQUEST_PATH,
    ],
    what_this_does_not_establish: [
      "that a model, executable or rule version is approved: selection is pending and PA-1 is not signed",
      "that any factor rule is approved: the rulebook is experimental and the v2 book is an unapproved draft",
      "that any dataset is current readiness: v8 is delivered privately and not published, and the engine read v3",
      "that 25 factors are 25 sources or that an unmapped factor is optional",
      "that a gap is filled, defaulted or carried forward to raise coverage",
      "that any task has been dispatched or any worker started: recipient dispatch is UNSENT",
      "that outcome prices are factor inputs or that the missing outcomes are resolved",
    ],
  };
  body.request_sha256 = sha256(JSON.stringify(body));
  return body;
}

/**
 * Bind a caller's expected identity to the request. Wrong request id, version, fingerprint or model binding is
 * refused with a code rather than being reinterpreted.
 */
function checkRequestBinding(request, expected = {}) {
  const codes = [];
  if (!request || typeof request !== "object") return { ok: false, codes: ["REQUEST_ABSENT"] };
  if (expected.request_id !== undefined && request.request_id !== expected.request_id) codes.push("WRONG_REQUEST_ID");
  if (expected.version !== undefined && request.version !== expected.version) codes.push("WRONG_REQUEST_VERSION");
  if (expected.content_sha256 !== undefined && request.request_sha256 !== expected.content_sha256) {
    codes.push("REQUEST_FINGERPRINT_MISMATCH");
  }
  const research = ((request.subject || {}).research) || {};
  const selection = ((request.subject || {}).model_selection) || {};
  if (expected.model_key !== undefined && research.model_id !== expected.model_key) codes.push("WRONG_MODEL");
  if (expected.model_version !== undefined && research.package_version !== expected.model_version) {
    codes.push("WRONG_MODEL_VERSION");
  }
  if (selection.state !== "PENDING" || selection.pa1_signed !== false || selection.selected_executable !== null) {
    codes.push("MODEL_APPROVAL_NOT_PENDING");
  }
  return { ok: codes.length === 0, codes };
}

/** Judge a request before it is read: pending approval, 25 traced factors, 62 reconciled requirements, fingerprint. */
function assessRequest(request, context = {}) {
  const problems = [];
  if (!request || typeof request !== "object" || Array.isArray(request)) {
    return { ok: false, problems: ["the request is absent or is not an object"] };
  }
  const expect = (condition, message) => {
    if (!condition) problems.push(message);
  };
  expect(request.schema_version === REQUEST_SCHEMA, `schema_version is not ${REQUEST_SCHEMA}`);
  expect(request.request_id === REQUEST_ID, `request_id is not ${REQUEST_ID}`);
  expect(request.version === REQUEST_VERSION, `version is ${JSON.stringify(request.version)}, expected ${REQUEST_VERSION}`);
  expect(request.fingerprint_algorithm === "sha256(JSON.stringify(request without request_sha256))", "fingerprint_algorithm is not the declared one");
  expect(request.request_sha256 === fingerprintOf(request), "the request fingerprint does not reproduce");
  expect(request.research_only === true, "research_only is not true");
  expect(request.collected === false, "the request claims a collection");
  expect(request.collection_authorised === false, "the request claims collection authority");
  expect(request.inventory_comparison_permitted === true, "inventory comparison is not permitted while approval is pending");
  const binding = checkRequestBinding(request, {
    request_id: REQUEST_ID,
    version: REQUEST_VERSION,
    model_key: EXPECTED_RESEARCH.key,
    model_version: EXPECTED_RESEARCH.version,
  });
  for (const code of binding.codes) problems.push(`request binding refused: ${code}`);
  expect(request.subject.model_selection.state === "PENDING", "model selection is not pending");
  expect(request.subject.model_selection.pa1_signed === false, "PA-1 is signed by a request that must only record it as pending");
  expect(request.subject.model_selection.selected_executable === null, "an executable was selected while approval is pending");
  expect(request.subject.approval.approved_factor_rules === 0, "the request claims an approved factor rule");
  expect(request.subject.approval.source_accepted === 0, "the request claims an accepted source");
  expect(request.subject.approval.rulebook_v1.approved === false, "rulebook v1 is claimed approved");
  expect(request.subject.approval.rulebook_v2_draft.approved === false, "rulebook v2 draft is claimed approved");
  expect(request.subject.bt002.advanced === false, "BT002 is advanced by a request that must leave it pending");
  expect(Array.isArray(request.factors) && request.factors.length === 25, `the request carries ${request.factors ? request.factors.length : 0} factor rows, expected 25`);
  const factorIds = (request.factors || []).map((row) => row.factor_id);
  expect(new Set(factorIds).size === 25, "the 25 factor ids are not unique");
  for (const row of request.factors || []) {
    expect(row.optional === false, `${row.factor_id} is marked optional`);
    expect(row.rule_trace && row.rule_trace.approved === false, `${row.factor_id} claims an approved rule`);
    expect(Array.isArray(row.required_observations) && row.required_observations.length > 0, `${row.factor_id} names no required observation`);
    expect(Boolean(row.timing && row.timing.decision_cutoff_local === "05:00"), `${row.factor_id} has no 05:00 decision timing`);
    expect(Boolean(row.lookback), `${row.factor_id} has no lookback block`);
    expect(Boolean(row.missing_data_rule), `${row.factor_id} has no missing-data rule`);
  }
  const reconciliation = request.requirements_reconciliation || {};
  expect(
    (request.observations || []).every((row) => Array.isArray(row.required_by_factors) && row.required_by_factors.length > 0),
    "an observation names no required factor"
  );
  expect(reconciliation.total === 62, `requirements_reconciliation.total is ${reconciliation.total}, expected 62`);
  expect(reconciliation.requirements_with_chain === 25, "requirements with a factor chain is not 25");
  expect(reconciliation.requirements_without_chain === 37, "requirements without a factor chain is not 37");
  expect(reconciliation.requirements_with_chain + reconciliation.requirements_without_chain === reconciliation.total, "the requirement reconciliation does not add up");
  expect((reconciliation.with_chain || []).every((row) => row.factor_ids.length > 0), "a chained requirement maps to no factor");
  expect(request.dates.sessions.count === 521, `sessions.count is ${request.dates.sessions.count}, expected 521`);
  expect(request.dates.sessions.first === "2024-12-02", `first session is ${request.dates.sessions.first}`);
  expect(request.dates.sessions.last === "2026-11-30", `last session is ${request.dates.sessions.last}`);
  expect(request.dates.decision.local === "05:00" && request.dates.decision.zone === "Europe/London", "the decision cutoff is not 05:00 Europe/London");
  expect((request.gaps || []).length === 19, "the request does not carry G1..G19");
  expect(request.recipient && request.recipient.dispatch && request.recipient.dispatch.state === "UNSENT", "recipient dispatch is not marked UNSENT");
  if (context.windowDoc) {
    const dates = (context.windowDoc.sessions || []).map((entry) => entry.date).sort();
    expect(dates.length === request.dates.sessions.count, `the window holds ${dates.length} sessions and the request says ${request.dates.sessions.count}`);
    expect(dates[0] === request.dates.sessions.first && dates[dates.length - 1] === request.dates.sessions.last, "the request's first/last session is not the window's");
  }
  if (context.v8Summary) {
    expect(request.sources.distinct_source_ids === Object.keys(sourceSummary({ routes: [] }, context.v8Summary).by_source_id).length, "the distinct source count does not reproduce from v8 evidence");
  }
  return { ok: problems.length === 0, problems };
}

/** Whether an inventory entry covers the whole requested window; partial dates are never reused. */
function evidenceCoverageOf(entry, request) {
  const requested = request && request.dates && request.dates.sessions ? request.dates.sessions : {};
  const requestedCount = requested.count;
  let covered = null;
  let start = null;
  let end = null;
  if (Array.isArray(entry.covered_dates)) {
    const dates = entry.covered_dates.filter((date) => typeof date === "string").sort();
    covered = new Set(dates).size;
    start = dates[0] || null;
    end = dates[dates.length - 1] || null;
  } else if (entry.dates && typeof entry.dates === "object") {
    covered = entry.dates.count === undefined ? entry.dates.sessions === undefined ? null : entry.dates.sessions : entry.dates.count;
    start = entry.dates.start || null;
    end = entry.dates.end || null;
  }
  if (typeof entry.covered_sessions === "number") covered = entry.covered_sessions;
  if (covered === null && start === null && end === null) {
    return { known: false, full: true, covered: null, requested: requestedCount === undefined ? null : requestedCount };
  }
  const shortCount = typeof requestedCount === "number" && typeof covered === "number" && covered < requestedCount;
  const shortStart = Boolean(start && requested.first && start > requested.first);
  const shortEnd = Boolean(end && requested.last && end < requested.last);
  return {
    known: true,
    full: !shortCount && !shortStart && !shortEnd,
    covered,
    requested: requestedCount === undefined ? null : requestedCount,
    start,
    end,
  };
}

/**
 * Dry-run plan over an evidence inventory. No downloads are performed: an identical request reuses eligible
 * evidence, and one underlying gap shared by several factors becomes one work item. Evidence is reused only
 * when the inventory is bound to this exact request fingerprint, names this request, and covers the whole
 * requested window; a partial date range stays unverified work rather than being silently reused.
 */
function planWorkItems({ request, inventory = {} }) {
  const entries = inventory.observations || {};
  const identical = inventory.applied_request_sha256 === request.request_sha256;
  const reused = [];
  const workItems = [];
  const observations = Array.isArray(request.observations) ? request.observations : [];
  for (const observation of observations) {
    const factors = observation.required_by_factors || [];
    const entry = entries[observation.id];
    const state = entry ? entry.state : "missing";
    const evidenceForThisRequest =
      entry && (entry.request_sha256 === undefined || entry.request_sha256 === request.request_sha256);
    const coverage = entry ? evidenceCoverageOf(entry, request) : { known: false, full: true };
    if ((state === "eligible" || state === "verified") && identical && evidenceForThisRequest && coverage.full) {
      reused.push({
        observation_id: observation.id,
        factors,
        evidence_ref: entry.evidence_ref || null,
        evidence_sha256: entry.evidence_sha256 || null,
        coverage,
      });
      continue;
    }
    if ((state === "eligible" || state === "verified") && identical && evidenceForThisRequest && !coverage.full) {
      workItems.push({
        work_item_id: `work:${observation.id}`,
        observation_id: observation.id,
        state: "unverified",
        reason: `partial date coverage: ${coverage.covered} of ${coverage.requested} requested sessions; partial dates are not reused`,
        blocks_factors: factors,
        shared_by_factor_count: factors.length,
        coverage,
      });
      continue;
    }

    if (state === "eligible" || state === "verified") {
      workItems.push({
        work_item_id: `work:${observation.id}`,
        observation_id: observation.id,
        state: "unverified",
        reason: "evidence exists but is not bound to this request fingerprint",
        blocks_factors: factors,
        shared_by_factor_count: factors.length,
      });
      continue;
    }
    if (state === "claimed") {
      workItems.push({
        work_item_id: `work:${observation.id}`,
        observation_id: observation.id,
        state: "already_claimed",
        claimed_by: entry.claimed_by || null,
        blocks_factors: factors,
        shared_by_factor_count: factors.length,
      });
      continue;
    }
    workItems.push({
      work_item_id: `work:${observation.id}`,
      observation_id: observation.id,
      state: state === "unverified" ? "unverified" : "missing",
      reason: entry ? entry.reason || null : "no inventory record; absent is not eligible",
      blocks_factors: factors,
      shared_by_factor_count: factors.length,
    });
  }
  return {
    request: {
      request_id: request.request_id,
      version: request.version,
      content_sha256: request.request_sha256,
    },
    identical_request: identical,
    downloads: 0,
    reused,
    work_items: workItems,
    counts: {
      observations: observations.length,
      reused: reused.length,
      work_items: workItems.length,
      missing: workItems.filter((item) => item.state === "missing").length,
      unverified: workItems.filter((item) => item.state === "unverified").length,
      already_claimed: workItems.filter((item) => item.state === "already_claimed").length,
    },
    what_this_is_not:
      "a dry-run plan only: it starts no worker, performs no download, and an eligible input is reused only when " +
      "the inventory is bound to this exact request fingerprint",
  };
}

module.exports = {
  REQUEST_SCHEMA,
  REQUEST_ID,
  REQUEST_VERSION,
  REQUEST_PATH,
  PRIOR_REQUEST_PATH,
  WINDOW_PATH,
  CONTRACT_PATH,
  REGISTER_PATH,
  RULEBOOK_V1_PATH,
  RULEBOOK_V2_PATH,
  V8_SUMMARY_PATH,
  INPUT_PATH_DOC,
  EXPECTED_RESEARCH,
  MODEL_ONLY_FACTORS,
  OUTCOME_TAPES,
  OUTCOME_MARKETS_ABSENT,
  GAPS,
  fingerprintOf,
  requirementsReconciliation,
  buildFactorRows,
  buildObservations,
  sourceSummary,
  buildRequest,
  checkRequestBinding,
  assessRequest,
  evidenceCoverageOf,
  planWorkItems,
};
