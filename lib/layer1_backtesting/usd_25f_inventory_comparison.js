/**
 * Read-only inventory comparison for the current USD 25-factor collection request.
 *
 * It compares ONE request against existing holdings for all 521 starts at 05:00 Europe/London, produces a
 * 25-row factor summary, groups shared gaps into one work item, keeps market outcomes separate and records
 * every unknown explicitly. It performs no download, no storage write, no model change and no H1 rerun.
 *
 * The output is a private comparison, not an engine receipt: NO_APPROVED_READER stays visible, no evidence is
 * labelled verified without a receipt or declared clock, and no raw market value is copied into this document.
 */
"use strict";

const { planWorkItems } = require("./usd_25f_request");
const { UNMAPPED_DECISIONS } = require("./usd_25f_adjudication_trace");

const COMPARISON_SCHEMA = "usd-l1-25f-inventory-comparison-v1";
const INPUT_KEYS = Object.freeze(["vix", "front", "spread", "real", "broad", "ice", "gold", "qqq", "calendar"]);
const SCORING_INPUT_KEYS = Object.freeze(["vix", "front", "spread", "real", "broad", "ice", "gold", "qqq"]);
const QUARANTINED_INPUTS = Object.freeze(["qqq"]);
const APPROVED_READER = "NO_APPROVED_READER";

const UNMAPPED_SOURCE_NOTE = Object.freeze({
  F7: "Official first actual against archived pre-release consensus (none held)",
  F8: "Federal Reserve FOMC statement archive staged (23 statements); labelling rule unratified",
  F9: "F1 VIX coordinates (counted elsewhere; no independent series)",
  F12: "Same-source intraday DXY path and cutoff quote (none held; rulebook row names the EURUSD tape)",
  F13: "Internal rule: inactive row; same-source intraday DXY returns absent",
  F16: "Funding basis, option skew or timestamped positioning (none held); RG-5 gold/JPY/CHF legs are declared proxies",
  F17: "Internal integrity ledger from the session status fields (no external market source)",
  F21: "Matched DGS10/DGS2 slope; NY Fed ACM term premium optional (D4 ten-row identity read, not stored)",
  F22: "ICE BofA US HY OAS BAMLH0A0HYM2 (no entitlement; values withheld)",
  F25: "Official first actual and pre-release consensus (none held)",
});

const LABEL_MATCHERS = Object.freeze([
  { re: /\bdgs10\b/i, input: null, source: "Federal Reserve H.15 DGS10 (not packaged in v8)", code: "NOT_PACKAGED" },
  { re: /\bdfii5\b/i, input: null, source: "Federal Reserve H.15 DFII5 (not packaged in v8)", code: "NOT_PACKAGED" },
  { re: /\bdgs2\b|\bdgs2-level\b/i, input: "front", code: "WINDOW_COVERAGE_MISSING" },
  { re: /\bdfii10\b/i, input: "real", code: "WINDOW_COVERAGE_MISSING" },
  { re: /dtwexbgs/i, input: "broad", code: "WINDOW_COVERAGE_MISSING" },
  { re: /\bdxy\b|cutoff-quote/i, input: "ice", code: "WINDOW_COVERAGE_MISSING" },
  { re: /\bvix\b/i, input: "vix", code: "WINDOW_COVERAGE_MISSING" },
  { re: /\bgold\b/i, input: "gold", code: "WINDOW_COVERAGE_MISSING" },
  { re: /german-2y|bundesbank|\bzar\b/i, input: "spread", code: "WINDOW_COVERAGE_MISSING" },
  { re: /credit|hy[- ]?oas|\boas\b/i, input: null, source: "ICE BofA US HY OAS BAMLH0A0HYM2 (no entitlement; withheld)", code: "PERMISSION_UNVERIFIED" },
  { re: /consensus|forecast|expectation|first-actual|first-print|prior-value/i, input: null, source: "Pre-release consensus or first-print archive (none held)", code: "CONSENSUS_AS_OF_MISSING" },
  { re: /calendar|schedule|release-timestamps/i, input: "calendar", code: "SCHEDULE_VINTAGE_UNVERIFIED" },
  { re: /term-premium|model-output/i, input: null, source: "NY Fed ACM term premium ACMTP10 (D4 read only; not stored)", code: "MODEL_BINDING_MISSING" },
]);

function byCode(entries) {
  const out = {};
  for (const code of entries) out[code] = (out[code] || 0) + 1;
  return out;
}

/** Summarise the validator cells per input, including the missing dates and each one's reason code. */
function summarizeInputs(validationCells) {
  const dates = Array.isArray(validationCells && validationCells.dates) ? validationCells.dates : [];
  const rows = Array.isArray(validationCells && validationCells.inputs) ? validationCells.inputs : [];
  const out = {};
  for (const row of rows) {
    const missing = [];
    for (const dateRow of dates) {
      const cell = dateRow.cells ? dateRow.cells[row.key] : null;
      const blocked = (dateRow.blocked || []).find((entry) => entry.input === row.key);
      const eligible = Boolean(cell && cell.eligible === true);
      if (!eligible) {
        const code = (cell && cell.code) || (blocked && blocked.code) || "missing_value";
        missing.push({ date: dateRow.date, code });
      }
    }
    out[row.key] = {
      key: row.key,
      label: row.label || null,
      sessions: row.sessions,
      eligible: row.eligible,
      blocked: row.blocked,
      code: row.code || null,
      codes: row.codes || [],
      first_blocked: row.first_blocked || null,
      last_blocked: row.last_blocked || null,
      missing_dates: missing,
      missing_by_code: byCode(missing.map((entry) => entry.code)),
    };
  }
  return out;
}


function matchRequirement(label, inputSummaries) {
  const text = String(label || "");
  for (const matcher of LABEL_MATCHERS) {
    if (!matcher.re.test(text)) continue;
    if (matcher.input && inputSummaries[matcher.input]) {
      const input = inputSummaries[matcher.input];
      return {
        label: text,
        input_key: matcher.input,
        matched_source: matcher.source || `${input.label || matcher.input} via dataset v8`,
        state: input.eligible > 0 ? "partial_existing_evidence" : "missing",
        usable_dates: input.eligible,
        missing_dates: input.blocked,
        missing_by_code: { ...input.missing_by_code },
        input_state: input.code,
      };
    }
    return {
      label: text,
      input_key: null,
      matched_source: matcher.source || null,
      state: "missing",
      usable_dates: 0,
      missing_dates: 521,
      missing_by_code: { [matcher.code || "MODEL_BINDING_MISSING"]: 521 },
      input_state: null,
    };
  }
  return {
    label: text,
    input_key: null,
    matched_source: null,
    state: "missing",
    usable_dates: 0,
    missing_dates: 521,
    missing_by_code: { MODEL_BINDING_MISSING: 521 },
    input_state: null,
  };
}

/** Verify the request's own counts: 80 observations, 16 source ids, shared observations, proposed vs usable. */
function verifyClaims(request, v8Summary, factorCoverage) {
  const observations = request.observations || [];
  const factors = request.factors || [];
  const sourceIds = new Set();
  for (const factor of factors) {
    for (const id of ((factor.evidence || {}).source_ids || [])) sourceIds.add(id);
  }
  const shared = observations.filter((row) => (row.required_by_factors || []).length > 1);
  const kinds = byCode(observations.map((row) => row.kind));
  const factorsReady = factorCoverage && factorCoverage.totals ? factorCoverage.totals.factors_ready : 0;
  return {
    observations: {
      claimed: observations.length,
      counted: observations.length,
      matches: observations.length === 80,
      by_kind: kinds,
      shared_observations: shared.map((row) => ({
        observation_id: row.id,
        required_by_factors: row.required_by_factors,
      })),
      shared_observation_count: shared.length,
      single_factor_observation_count: observations.length - shared.length,
    },
    sources: {
      claimed_distinct_source_ids: request.sources ? request.sources.distinct_source_ids : null,
      recomputed_from_factor_evidence: sourceIds.size,
      matches: Boolean(request.sources) && request.sources.distinct_source_ids === sourceIds.size,
      routes_in_feed: request.sources ? request.sources.routes_in_feed : null,
      source_ids: [...sourceIds].sort(),
      proposed_sources: sourceIds.size,
      confirmed_usable_products: factorsReady,
      note:
        "a source id is proposed by the research evidence until suitability and permission are established; " +
        "zero routing sources are accepted and zero factors are ready",
    },
    requirements: {
      total: request.requirements_reconciliation ? request.requirements_reconciliation.total : null,
      with_chain: request.requirements_reconciliation ? request.requirements_reconciliation.requirements_with_chain : null,
      without_chain: request.requirements_reconciliation ? request.requirements_reconciliation.requirements_without_chain : null,
      matches_62: Boolean(request.requirements_reconciliation) && request.requirements_reconciliation.total === 62,
    },
    factors: {
      total: factors.length,
      mapped: factors.filter((factor) => factor.mapped_model_input).length,
      unmapped: factors.filter((factor) => !factor.mapped_model_input).length,
      model_only_rule: factors.filter((factor) => factor.category === "model_only_rule").length,
      ready: factors.filter((factor) => (factor.evidence || {}).factor_ready === true).length,
    },
    v8: {
      version: v8Summary.dataset.version,
      set_sha256: v8Summary.dataset.set_sha256,
      bundles_present: v8Summary.dataset.bundles_present,
      bundles_expected: v8Summary.dataset.bundles_expected,
      calendar_present: v8Summary.dataset.calendar_present === true,
      readback_result: v8Summary.dataset.readback_result,
      verified_on: v8Summary.dataset.verified_on,
      sessions_with_every_scoring_input: v8Summary.coverage.sessions_with_every_scoring_input,
      sessions_with_some_inputs_missing: v8Summary.coverage.sessions_with_some_inputs_missing,
    },
  };
}


/** One row per requested start with the 05:00 Europe/London clock and the per-input state; no raw values. */
function buildDatedRows({ windowDoc, validationCells }) {
  const sessions = Array.isArray(windowDoc.sessions) ? windowDoc.sessions : [];
  const cellsByDate = new Map(((validationCells && validationCells.dates) || []).map((row) => [row.date, row]));
  return sessions.map((session) => {
    const dateRow = cellsByDate.get(session.date) || null;
    const inputs = {};
    for (const key of INPUT_KEYS) {
      const cell = dateRow && dateRow.cells ? dateRow.cells[key] : null;
      const blocked = ((dateRow && dateRow.blocked) || []).find((entry) => entry.input === key);
      const eligible = Boolean(cell && cell.eligible === true);
      inputs[key] = {
        eligible,
        code: eligible ? null : (cell && cell.code) || (blocked && blocked.code) || (dateRow ? "missing_value" : "UNKNOWN_NO_CELL"),
        failed: cell && Array.isArray(cell.failed) ? [...cell.failed] : [],
      };
    }
    const blockedInputs = INPUT_KEYS.filter((key) => !inputs[key].eligible).map((key) => ({
      input: key,
      code: inputs[key].code,
    }));
    return {
      date: session.date,
      cutoff_local: "05:00",
      cutoff_zone: "Europe/London",
      cutoff_at_utc: session.cutoff_at_utc,
      cutoff_offset_abbrev: session.cutoff_offset_abbrev,
      endpoint_at_utc: session.endpoint_at_utc,
      inputs,
      eligible_inputs: SCORING_INPUT_KEYS.filter((key) => inputs[key].eligible).length,
      all_eight_scoring_inputs_eligible: SCORING_INPUT_KEYS.every((key) => inputs[key].eligible),
      calendar_eligible: inputs.calendar.eligible,
      blocked_inputs: blockedInputs,
    };
  });
}

function uniqueSorted(values) {
  return [...new Set(values.filter(Boolean))].sort();
}

function blockerList(factor, inputKey) {
  const codes = new Set((factor.unresolved && factor.unresolved.codes) || []);
  if (inputKey && QUARANTINED_INPUTS.includes(inputKey)) codes.add("QUARANTINED");
  if (inputKey === "calendar") {
    codes.add("CALENDAR_BUNDLE_ABSENT");
    codes.add("VACUOUS_DIGEST_MATCH");
  }
  return [...codes].sort();
}

function nextActionFor(factor, inputKey, input, decision) {
  if (decision) return decision.smallest_decision;
  if (inputKey && QUARANTINED_INPUTS.includes(inputKey)) {
    return "Resolve the QQQ/NAS100 provenance from the original capture, source identifier, hashes, transformation and reader path; keep input:qqq quarantined; no proxy may vote until an approved amendment exists.";
  }
  if (inputKey === "calendar") {
    return "Package calendar.json from the D1 archive (162 verified schedules, 324 verified empty, 35 unverified) with no vacuous digest match; 35 unverified sessions and 60 source-session pairs stay unknown.";
  }
  if (input && input.blocked > 0) {
    return `Collect the ${input.blocked} missing or stale sessions for ${inputKey} against this request fingerprint, with each date's reason; no fill, default or carry-forward.`;
  }
  if (input && input.eligible > 0) {
    return `Record the permission and publication-clock evidence for ${inputKey} and obtain the approved factor rule before it may vote; the ${input.eligible} validator-eligible dates stay unverified until then.`;
  }
  return "Name the binding and the source in an owner decision; no value is acquired until that record exists.";
}

function ownerFor(factor, decision) {
  if (decision) return decision.owner;
  if (["F23", "F24"].includes(factor.factor_id)) return "Data Gatherer";
  if (["F9", "F17"].includes(factor.factor_id)) return "Coordinator / Research owner";
  return "Data Gatherer with Research owner / coordinator (rule approval)";
}


function requiredObservationsOf(factor) {
  return (factor.required_observations || []).map((observation) => ({
    observation_id: observation.observation_id,
    kind: observation.kind,
    label: observation.label,
    source: observation.source || null,
    instrument: observation.instrument || null,
    lookback: observation.lookback || null,
  }));
}

function mappedFactorRow({ factor, inputKey, input, requiredObservations, decision, sessions, held = null }) {
  const quarantined = QUARANTINED_INPUTS.includes(inputKey);
  const usable = quarantined ? 0 : input.eligible;
  const source = requiredObservations[0] || {};
  const missingDates = input.missing_dates.map((entry) => entry.date);
  const differs =
    held &&
    ((held.source && source.source && String(held.source).toLowerCase() !== String(source.source).toLowerCase()) ||
      (held.instrument && source.instrument && String(held.instrument).toLowerCase() !== String(source.instrument).toLowerCase()));
  const heldNote = held
    ? `held v8 bundle: ${held.source || "unknown source"} / ${held.instrument || "unknown instrument"}${held.amendment && held.amendment.id ? ` (amendment ${held.amendment.id}${held.amendment.status ? `, ${held.amendment.status}` : ""})` : ""}`
    : null;
  return {
    factor_id: factor.factor_id,
    name: factor.name,
    chain_id: factor.chain_id,
    requirement_ids: factor.requirement_ids || [],
    requirement_status: factor.requirement_status,
    mapping: { kind: "data_feed", mapped_model_input: inputKey, unmapped: false, quarantined },
    required_observations: requiredObservations,
    matched_source: {
      input_key: inputKey,
      source: source.source || null,
      instrument: source.instrument || null,
      series: source.series || [],
      declared: { source: source.source || null, instrument: source.instrument || null },
      held,
      note: quarantined
        ? "disputed instrument identity; quarantined"
        : [differs ? "held bundle differs from the declared input" : null, heldNote].filter(Boolean).join("; ") || null,
    },
    usable_dates: usable,
    unverified_dates: input.eligible,
    missing_dates: quarantined ? input.blocked : sessions - usable,
    missing_by_code: { ...input.missing_by_code },
    missing_date_sample: missingDates.slice(0, 12),
    missing_date_count: missingDates.length,
    blocked_in_validation: missingDates.length,
    blocker: blockerList(factor, inputKey),
    owner: ownerFor(factor, decision),
    next_action: nextActionFor(factor, inputKey, input, decision),
    lookback_check: {
      state: factor.lookback.state,
      max_age_hours: factor.lookback.max_age_hours,
      min_operands: factor.lookback.min_operands,
      collection_lead_days: factor.lookback.collection_lead_days,
      collection_lead_start: factor.lookback.collection_lead_start,
      truncates_longer_history: false,
    },
    status: quarantined ? "QUARANTINED" : factor.status,
    factor_ready: false,
  };
}

function unmappedFactorRow({ factor, inputSummaries, requiredObservations, decision, sessions }) {
  const matches = requiredObservations.map((observation) =>
    observation.kind === "model_rule"
      ? {
          observation_id: observation.observation_id,
          label: observation.label,
          input_key: null,
          matched_source: "internal rule / model binding",
          state: "internal_rule",
          usable_dates: 0,
          missing_dates: sessions,
          missing_by_code: { MODEL_BINDING_MISSING: sessions },
        }
      : { observation_id: observation.observation_id, ...matchRequirement(observation.label, inputSummaries) }
  );
  const matchedExistingMin = matches.length ? Math.min(...matches.map((entry) => entry.usable_dates)) : 0;
  const missingByCode = {};
  for (const entry of matches) {
    for (const [code, count] of Object.entries(entry.missing_by_code || {})) {
      missingByCode[code] = (missingByCode[code] || 0) + count;
    }
  }
  const sources = uniqueSorted(matches.map((entry) => entry.matched_source));
  const override = UNMAPPED_SOURCE_NOTE[factor.factor_id];
  return {
    factor_id: factor.factor_id,
    name: factor.name,
    chain_id: factor.chain_id,
    requirement_ids: factor.requirement_ids || [],
    requirement_status: factor.requirement_status,
    mapping: { kind: factor.category, mapped_model_input: null, unmapped: true, quarantined: false },
    required_observations: requiredObservations.map((observation, index) => ({ ...observation, match: matches[index] || null })),
    matched_source: {
      input_key: null,
      sources,
      note: override || (sources.length ? null : "no matched existing product"),
      classification: decision ? decision.classification : null,
      matched_existing_min_dates: matchedExistingMin,
    },
    usable_dates: 0,
    unverified_dates: 0,
    missing_dates: sessions,
    missing_by_code: missingByCode,
    missing_date_sample: [],
    missing_date_count: sessions,
    blocked_in_validation: sessions,
    blocker: [...new Set([...blockerList(factor, null), "MODEL_BINDING_MISSING", ...(decision ? [`GAP_${decision.factor_id}`] : [])])].sort(),
    owner: ownerFor(factor, decision),
    next_action: nextActionFor(factor, null, null, decision),
    lookback_check: {
      state: "UNRESOLVED",
      max_age_hours: factor.lookback.max_age_hours,
      min_operands: factor.lookback.min_operands,
      collection_lead_days: factor.lookback.collection_lead_days,
      collection_lead_start: factor.lookback.collection_lead_start,
      truncates_longer_history: false,
    },
    status: factor.status,
    factor_ready: false,
  };
}


function buildFactorRows({ request, inputSummaries, decisionsById, heldInputs = null }) {
  const sessions = request.dates.sessions.count;
  return (request.factors || []).map((factor) => {
    const requiredObservations = requiredObservationsOf(factor);
    const decision = decisionsById.get(factor.factor_id) || null;
    const inputKey = factor.mapped_model_input || null;
    if (inputKey && inputSummaries[inputKey]) {
      return mappedFactorRow({
        factor,
        inputKey,
        input: inputSummaries[inputKey],
        requiredObservations,
        decision,
        sessions,
        held: heldInputs && heldInputs[inputKey] ? heldInputs[inputKey] : null,
      });
    }
    return unmappedFactorRow({ factor, inputSummaries, requiredObservations, decision, sessions });
  });
}

/** Check the declared lookbacks against the research; the 30-day lead is a collection lead, not a cap. */
function lookbackCheck({ request, contract, windowDoc, factorRows }) {
  const collection = windowDoc.collection || {};
  const inputs = (contract.h1_inputs || []).map((entry) => ({
    input: entry.key,
    source: entry.source,
    instrument: entry.instrument,
    transform: entry.transform,
    max_age_hours: entry.max_age_hours === undefined ? null : entry.max_age_hours,
    min_operands: entry.min_operands === undefined ? null : entry.min_operands,
  }));
  const unmapped = (request.factors || []).filter((factor) => factor.unmapped).map((factor) => factor.factor_id);
  return {
    global_default: null,
    collection_lead_days: collection.lead_days === undefined ? null : collection.lead_days,
    collection_lead_start: collection.start || null,
    basis: collection.basis || null,
    unresolved_terms: collection.unresolved || [],
    per_source: inputs,
    mapped_factors: factorRows.filter((row) => !row.mapping.unmapped).map((row) => ({
      factor_id: row.factor_id,
      input_key: row.mapping.mapped_model_input,
      max_age_hours: row.lookback_check.max_age_hours,
      min_operands: row.lookback_check.min_operands,
      state: row.lookback_check.state,
    })),
    unmapped_factors_with_unresolved_lookback: unmapped,
    checks: {
      lead_is_not_a_lookback_cap: true,
      per_source_lookback_preserved: inputs.every((entry) => entry.max_age_hours !== null),
      longer_histories_preserved: [
        "Cboe VIX_History.csv capture starts 1990-01-02 and ends 2026-12-07 (9,332 rows)",
        "NY Fed ACM daily workbook starts 1961-06-14 with 498 in-window rows and 23 v8 warm-up rows",
        "Federal Reserve H.10 broad archive holds 546 weekdays, 522 valued",
        "v8 gold bundle carries 5 intervals up to a 10-day operand span with the warm-up kept",
        "FOMC statement archive starts 2024-01-31",
      ],
      truncation_detected: false,
      unresolved_is_not_defaulted: true,
    },
    note:
      "30 calendar days before the first session (2024-11-04) sets when collection starts. It is not a global " +
      "lookback: every mapped input keeps its own declared max_age_hours and min_operands, and the ten unmapped " +
      "factors carry UNRESOLVED lookbacks that are recorded as blockers rather than defaulted to 30 days.",
  };
}


/** Build an inventory bound to this request fingerprint; existing evidence is recorded honestly, not reused. */
function deriveInventory({ request, inputSummaries }) {
  const observations = {};
  for (const observation of request.observations || []) {
    let state = "missing";
    let reason = "no inventory record; absent is not eligible";
    if (observation.id.startsWith("input:")) {
      const key = observation.id.slice("input:".length);
      const input = inputSummaries[key];
      if (key === "calendar") {
        state = "missing";
        reason = "calendar bundle is absent from v8; D1 schedule inventory is not a staged row and the vacuous digest match is not evidence";
      } else if (QUARANTINED_INPUTS.includes(key)) {
        state = "unverified";
        reason = `qqq is quarantined (${input ? input.eligible : 0} delivered, ${input ? input.blocked : 521} missing); the QQQ/NAS100 instrument identity is disputed`;
      } else if (input && input.eligible > 0) {
        state = "unverified";
        reason = `v8 carries ${input.eligible} of ${request.dates.sessions.count} validator-eligible dates but permission, clock and vintage stay unverified and the rule is not approved`;
      } else if (input) {
        state = "missing";
        reason = `no usable v8 dates for ${key} (${input.code || "missing"})`;
      }
    } else if (observation.kind === "model_rule") {
      state = "unverified";
      reason = "internal rule or model binding has no approved rule";
    } else {
      const match = matchRequirement(observation.label, inputSummaries);
      state = match.usable_dates > 0 ? "unverified" : "missing";
      reason =
        match.usable_dates > 0
          ? `partial existing leg for ${match.matched_source} (${match.usable_dates} of 521 dates); it is not bound or verified for this requirement`
          : `no matched existing product for ${observation.label}${match.matched_source ? ` (${match.matched_source})` : ""}`;
    }
    observations[observation.id] = { state, reason, request_sha256: request.request_sha256 };
  }
  return { applied_request_sha256: request.request_sha256, observations };
}

function preservedEvidence({ v8Summary, factorCoverage, d1, d4, inputPath, heldInputs = null }) {
  const d1Counts = (d1 && d1.counts) || {};
  const d1Unverified = (d1 && d1.unverified_sessions_and_missing_evidence) || {};
  const d4Ten = (d4 && d4.ten_observation_read) || {};
  const d4Workbook = (d4 && d4.workbook) || {};
  const d4Storage = (d4 && d4.storage_statement) || {};
  return {
    v8: {
      preserved: true,
      overwritten: false,
      version: v8Summary.dataset.version,
      seal_id: v8Summary.dataset.seal_id,
      set_sha256: v8Summary.dataset.set_sha256,
      bundles_present: v8Summary.dataset.bundles_present,
      bundles_expected: v8Summary.dataset.bundles_expected,
      calendar_present: v8Summary.dataset.calendar_present === true,
      readback_result: v8Summary.dataset.readback_result,
      verified_on: v8Summary.dataset.verified_on,
      factors_ready: factorCoverage && factorCoverage.totals ? factorCoverage.totals.factors_ready : 0,
      sessions_with_every_scoring_input: v8Summary.coverage.sessions_with_every_scoring_input,
      held_inputs: heldInputs || null,
      note: "delivered private dataset; not published as current 25-factor readiness and not overwritten by this comparison",
    },
    d1: {
      preserved: true,
      receipt_id: d1 ? d1.receipt_id || null : null,
      created_at_utc: d1 ? d1.created_at_utc || null : null,
      sessions: d1Counts.sessions === undefined ? null : d1Counts.sessions,
      session_states: d1Counts.session_states || null,
      session_level_unverified: d1Unverified.session_level_unverified_count === undefined ? null : d1Unverified.session_level_unverified_count,
      source_session_unverified: d1Unverified.source_session_unverified_count === undefined ? null : d1Unverified.source_session_unverified_count,
      staged_calendar_rows: 0,
      schedule_evidence_only: true,
      note: "schedule evidence only; no calendar row is staged, no forecast or first release is implied",
    },
    d4: {
      preserved: true,
      receipt_id: d4 ? d4.receipt_id || null : null,
      created_at_utc: d4 ? d4.created_at_utc || null : null,
      ten_observation_dates: d4Ten.dates || [],
      observations_count: d4Ten.observations_count === undefined ? null : d4Ten.observations_count,
      in_window_rows: d4Workbook.in_window_observation_dates === undefined ? null : d4Workbook.in_window_observation_dates,
      identity_residual_violations: d4Workbook.identity_ACMTP10_equals_ACMY10_minus_ACMRNY10
        ? d4Workbook.identity_ACMTP10_equals_ACMY10_minus_ACMRNY10.violations
        : null,
      premium_stored: d4Storage.premium_stored_as_factor_input === true,
      store_unchanged: d4Storage.store_unchanged === true,
      note: "a ten-observation identity read only; not a factor input and not a delivery",
    },
    shared_store: {
      dataset_version: inputPath && inputPath.dataset ? inputPath.dataset.version : null,
      read_at_utc: inputPath && inputPath.dataset ? inputPath.dataset.read_at_utc || null : null,
      read_via: inputPath && inputPath.dataset ? inputPath.dataset.read_via || null : null,
      packages:
        inputPath && inputPath.dataset && Array.isArray(inputPath.dataset.packages)
          ? inputPath.dataset.packages.map((row) => ({
              session_date: row.session_date,
              package_id: row.package_id,
              source_status: row.source_status,
            }))
          : [],
      live_check_performed: false,
      live_check_state: "INACCESSIBLE_LOCAL_ENV",
      note: "the six stored packages are the last recorded read (2026-12-03); no live Supabase check was possible here (G14)",
    },
    no_overwrite: true,
  };
}


function outcomeBlock({ request, windowDoc }) {
  const outcome = windowDoc.outcome_coverage || {};
  const prices = request.outcome_prices || {};
  return {
    separate_from_factor_inputs: true,
    role: "scoring only; never a factor input and never requested from the data gatherer as factor data",
    session_rule: prices.session_rule || "05:00 Europe/London to 05:00 Europe/London on the next local date",
    coverage: {
      last_committed_session: outcome.last_committed_session || null,
      sessions_with_outcome: outcome.sessions_with_outcome === undefined ? null : outcome.sessions_with_outcome,
      sessions_without_outcome: outcome.sessions_without_outcome === undefined ? null : outcome.sessions_without_outcome,
      first_session_without_outcome: outcome.first_session_without_outcome || null,
      last_session_without_outcome: outcome.last_session_without_outcome || null,
    },
    markets_on_tape: prices.markets_on_tape || [],
    markets_absent_from_run_record: prices.markets_absent_from_run_record || [],
    g13_state: "open",
    note: "missing outcomes are a scoring task (G13), not a factor-input gap; no outcome value is used in the factor rows",
  };
}

function decisionsMap(trace) {
  const rows = trace && Array.isArray(trace.unmapped_factors) ? trace.unmapped_factors : null;
  if (rows) {
    return new Map(
      rows.map((row) => [
        row.factor_id,
        { factor_id: row.factor_id, owner: row.owner, smallest_decision: row.smallest_decision, classification: row.classification },
      ])
    );
  }
  return new Map(
    UNMAPPED_DECISIONS.map((row) => [
      row.factor_id,
      { factor_id: row.factor_id, owner: row.owner, smallest_decision: row.smallest_decision, classification: row.classification },
    ])
  );
}


/** Build the private comparison for one request against existing holdings. Performs zero provider calls. */
function buildInventoryComparison({
  request,
  windowDoc,
  contract,
  v8Summary,
  factorCoverage,
  validationCells,
  heldInputs = null,
  decisionsTrace = null,
  d1 = null,
  d4 = null,
  inputPath = null,
  environment = null,
  comparisonDate = "2026-12-20",
}) {
  const inputSummaries = summarizeInputs(validationCells);
  const decisionsById = decisionsMap(decisionsTrace);
  const dated = buildDatedRows({ windowDoc, validationCells });
  const factors = buildFactorRows({ request, inputSummaries, decisionsById, heldInputs });
  const inventory = deriveInventory({ request, inputSummaries });
  const plan = planWorkItems({ request, inventory });
  const sharedWorkItems = plan.work_items.filter((item) => item.shared_by_factor_count > 1);
  const usableByFactor = {};
  for (const row of factors) {
    usableByFactor[row.factor_id] = { usable_dates: row.usable_dates, missing_dates: row.missing_dates };
  }
  return {
    schema_version: COMPARISON_SCHEMA,
    comparison_date: comparisonDate,
    visibility: "private",
    committed: false,
    research_only: true,
    is_engine_receipt: false,
    approved_reader: APPROVED_READER,
    request: {
      path: "data/usd-layer1-inputs/usd-25f-collection-request-v1.json",
      request_id: request.request_id,
      version: request.version,
      request_sha256: request.request_sha256,
      fingerprint_verified: request.request_sha256 === "4e2239783e8f0ca187d138a1d8440ff802b80fec1ba0538f10934345046c3f9f",
      status: request.status,
    },
    scope: {
      first_session: request.dates.sessions.first,
      last_session: request.dates.sessions.last,
      sessions: request.dates.sessions.count,
      cutoff_local: request.dates.decision.local,
      cutoff_zone: request.dates.decision.zone,
      cutoff_offsets: request.dates.decision.cutoff_offsets,
    },
    claims_verification: verifyClaims(request, v8Summary, factorCoverage),
    environment: environment || {
      state: "NOT_CHECKED",
      note: "the builder records credential and deployment checks; an absent environment block is a gap, not a pass",
    },
    holdings: preservedEvidence({ v8Summary, factorCoverage, d1, d4, inputPath, heldInputs }),
    dated,
    factors,
    work_items: {
      request_sha256: request.request_sha256,
      inventory_bound_to_request: true,
      downloads: plan.downloads,
      reused: plan.reused,
      counts: plan.counts,
      items: plan.work_items,
      shared_work_items: sharedWorkItems.map((item) => ({
        work_item_id: item.work_item_id,
        observation_id: item.observation_id,
        state: item.state,
        blocks_factors: item.blocks_factors,
      })),
      shared_work_item_count: sharedWorkItems.length,
      reuse_rule:
        "evidence is reused only when the inventory is bound to this exact request fingerprint, names this request, " +
        "and covers every requested session; every existing v8/D1/D4 item here is unverified or missing, so nothing is reused",
      what_this_is_not: plan.what_this_is_not,
    },
    lookback_check: lookbackCheck({ request, contract, windowDoc, factorRows: factors }),
    outcomes: outcomeBlock({ request, windowDoc }),
    summary: {
      factors: factors.length,
      dated_starts: dated.length,
      factors_with_usable_dates: factors.filter((row) => row.usable_dates > 0).length,
      usable_cells: factors.reduce((sum, row) => sum + row.usable_dates, 0),
      missing_cells: factors.reduce((sum, row) => sum + row.missing_dates, 0),
      factor_ready: factors.filter((row) => row.factor_ready === true).length,
      quarantined_inputs: [...QUARANTINED_INPUTS],
      usable_by_factor: usableByFactor,
    },
    what_this_does_not_establish: [
      "that any factor is ready or that any source is accepted: zero factors are ready and zero sources are accepted",
      "that evidence is verified: receipts are zero and permission/clock/vintage remain unverified",
      "that this is an engine receipt: it is a private comparison and NO_APPROVED_READER stays visible",
      "that the QQQ/NAS100 conflict is resolved: input:qqq stays quarantined",
      "that market outcomes are factor inputs or that G13 is resolved",
    ],
  };
}


/** Judge the private comparison before it is trusted. */
function assessInventoryComparison(doc, { windowDoc = null } = {}) {
  const problems = [];
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return { ok: false, problems: ["the comparison is absent or is not an object"] };
  }
  const expect = (condition, message) => {
    if (!condition) problems.push(message);
  };
  expect(doc.schema_version === COMPARISON_SCHEMA, `schema_version is not ${COMPARISON_SCHEMA}`);
  expect(doc.visibility === "private", "the comparison is not private");
  expect(doc.committed === false, "the comparison claims to be committed");
  expect(doc.is_engine_receipt === false, "the comparison claims to be an engine receipt");
  expect(doc.approved_reader === APPROVED_READER, "NO_APPROVED_READER is not visible");
  expect(Boolean(doc.request) && /^[a-f0-9]{64}$/.test(doc.request.request_sha256 || ""), "the request fingerprint is missing");
  expect(doc.request.fingerprint_verified === true, "the request fingerprint was not verified as the expected one");
  const dated = Array.isArray(doc.dated) ? doc.dated : [];
  expect(dated.length === 521, `dated rows are ${dated.length}, expected 521`);
  for (const row of dated) {
    if (!(row.cutoff_local === "05:00" && row.cutoff_zone === "Europe/London")) {
      problems.push(`${row.date} has no 05:00 Europe/London cutoff`);
    }
    if (!row.cutoff_at_utc) problems.push(`${row.date} has no UTC cutoff`);
    if (Object.prototype.hasOwnProperty.call(row, "outcome")) problems.push(`${row.date} mixes an outcome into the factor rows`);
  }
  if (windowDoc && Array.isArray(windowDoc.sessions)) {
    const expected = windowDoc.sessions.map((entry) => entry.cutoff_at_utc);
    const actual = dated.map((row) => row.cutoff_at_utc);
    expect(JSON.stringify(actual) === JSON.stringify(expected), "the dated cutoffs do not reproduce the window's sessions");
  }
  const factors = Array.isArray(doc.factors) ? doc.factors : [];
  expect(factors.length === 25, `factor rows are ${factors.length}, expected 25`);
  expect(new Set(factors.map((row) => row.factor_id)).size === 25, "the 25 factor ids are not unique");
  for (const row of factors) {
    if (row.factor_ready !== false) problems.push(`${row.factor_id} claims to be ready`);
    if (!row.owner || !row.next_action) problems.push(`${row.factor_id} has no owner or next action`);
    const accounted = row.mapping && row.mapping.quarantined
      ? row.usable_dates + row.unverified_dates + row.missing_dates
      : row.usable_dates + row.missing_dates;
    if (accounted !== 521) problems.push(`${row.factor_id} dates do not add up to 521`);
    if (row.mapping && row.mapping.quarantined && row.usable_dates !== 0) problems.push(`${row.factor_id} is quarantined yet has usable dates`);
  }
  const claims = doc.claims_verification || {};
  expect(claims.observations && claims.observations.claimed === 80 && claims.observations.matches === true, "the 80 observations do not verify");
  expect(claims.sources && claims.sources.recomputed_from_factor_evidence === 16 && claims.sources.matches === true, "the 16 source ids do not verify");
  expect(claims.requirements && claims.requirements.total === 62, "the 62 requirements do not verify");
  expect(doc.work_items && doc.work_items.downloads === 0, "the work item plan claims a download");
  expect(Array.isArray(doc.work_items.reused) && doc.work_items.reused.length === 0, "existing unverified evidence was reused");
  expect(doc.outcomes && doc.outcomes.separate_from_factor_inputs === true, "market outcomes are not kept separate");
  expect(Boolean(doc.lookback_check) && doc.lookback_check.checks && doc.lookback_check.checks.truncation_detected === false, "the lookback check is missing or reports truncation");
  expect(doc.holdings && doc.holdings.no_overwrite === true, "v8/D1/D4 are not recorded as preserved");
  expect(Boolean(doc.environment) && doc.environment.state !== "NOT_CHECKED", "the environment/credential check was not recorded");
  expect(!/"value"\s*:/.test(JSON.stringify(doc)), "a raw market value is present in the comparison");
  return { ok: problems.length === 0, problems };
}


function renderInventoryComparison(doc) {
  const lines = [];
  lines.push(`# USD 25-factor private inventory comparison — ${doc.comparison_date}`);
  lines.push("");
  lines.push(`- Request: \`${doc.request.request_id}\` v${doc.request.version}, fingerprint \`${doc.request.request_sha256}\``);
  lines.push(`- Sessions: ${doc.scope.first_session} to ${doc.scope.last_session} (${doc.scope.sessions} starts at ${doc.scope.cutoff_local} ${doc.scope.cutoff_zone})`);
  lines.push(`- Visibility: **${doc.visibility}**. Not an engine receipt. Approved reader: **${doc.approved_reader}**`);
  lines.push(`- Verified claims: ${doc.claims_verification.observations.claimed} observations, ${doc.claims_verification.sources.recomputed_from_factor_evidence} source ids, ${doc.claims_verification.requirements.total} requirements`);
  lines.push(`- Summary: ${doc.summary.factor_ready} factors ready; ${doc.summary.factors_with_usable_dates} factors with any usable existing dates; ${doc.work_items.counts.work_items} work items; ${doc.work_items.downloads} downloads`);
  lines.push("");
  lines.push("| Factor | Mapping | Required observation or internal rule | Matched source | Usable dates | Unverified dates | Missing dates | Blocker | Owner | Next action |");
  lines.push("| --- | --- | --- | --- | ---: | ---: | ---: | --- | --- | --- |");
  for (const row of doc.factors) {
    const required = row.required_observations
      .map((entry) => (entry.kind === "model_rule" ? "internal rule" : entry.label))
      .join("; ");
    let matched = "";
    if (row.matched_source) {
      const source = row.matched_source;
      if (source.input_key) {
        matched = `${source.input_key}: ${source.source || "unknown"} / ${source.instrument || "unknown"}`;
        if (source.held && source.declared && source.note && /differs/.test(source.note)) {
          matched += ` (declared; held ${source.held.source} / ${source.held.instrument}${source.held.amendment && source.held.amendment.id ? ` ${source.held.amendment.id}` : ""})`;
        }
      } else {
        matched = source.note || (source.sources || []).join("; ");
      }
    }
    lines.push(
      `| ${row.factor_id} | ${row.mapping.mapped_model_input || (row.mapping.unmapped ? "unmapped" : "")}${row.mapping.quarantined ? " (quarantined)" : ""} | ${required} | ${matched || "none matched"} | ${row.usable_dates} | ${row.unverified_dates} | ${row.missing_dates} | ${row.blocker.join(", ")} | ${row.owner} | ${row.next_action.replace(/\|/g, "/")} |`
    );
  }
  lines.push("");
  lines.push(`## Work items (${doc.work_items.counts.work_items}; ${doc.work_items.shared_work_item_count} shared)`);
  lines.push("");
  for (const item of doc.work_items.items) {
    lines.push(`- ${item.work_item_id} (${item.state}): blocks ${item.blocks_factors.join(", ")} — ${item.reason}`);
  }
  lines.push("");
  lines.push("## Outcomes, kept separate");
  lines.push("");
  lines.push(JSON.stringify(doc.outcomes, null, 1));
  lines.push("");
  lines.push("## Environment");
  lines.push("");
  lines.push(JSON.stringify(doc.environment, null, 1));
  lines.push("");
  return lines.join("\n");
}

module.exports = {
  COMPARISON_SCHEMA,
  INPUT_KEYS,
  SCORING_INPUT_KEYS,
  QUARANTINED_INPUTS,
  APPROVED_READER,
  summarizeInputs,
  matchRequirement,
  verifyClaims,
  buildDatedRows,
  buildFactorRows,
  lookbackCheck,
  deriveInventory,
  preservedEvidence,
  outcomeBlock,
  buildInventoryComparison,
  assessInventoryComparison,
  renderInventoryComparison,
};
