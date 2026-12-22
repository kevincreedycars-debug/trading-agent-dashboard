/**
 * The F17 data-quality ledger, built as code from the evidence the V2 input path already evaluates.
 *
 * F17 is the one factor the 2026-11-04 adjudication certifies as required: a non-voting gate on the per-source
 * timing, identity and completeness ledger, with declared model criticality. It adds no feed - it reads the
 * validator's cells (what was present, verified, clocked, named and old on each morning) and writes one ledger
 * row per session per input, plus the four independent session-status fields the confirmed specification names:
 * input completeness, input verification, decision status and label availability. No field implies another.
 *
 * The criticality gate itself (which inputs the model treats as indispensable, and the seven-clock to F17 state
 * mapping, A-14) is a model decision: this module leaves `model_criticality` null and records that it is
 * declared at PA-1. It approves nothing and collects nothing.
 *
 * Research only. Pure functions over a validation record; no network, no storage write.
 */
"use strict";

const SCHEMA = "usd-l1-25f-quality-ledger-v1";
const AS_OF = "2026-12-22";
const MODEL_CRITICALITY_NOTE = "declared by the model at PA-1 (A-14); this ledger carries the evidence, not the gate";

function clockState(cell) {
  if (!cell || cell.present !== true) return "absent";
  return Array.isArray(cell.failed) && cell.failed.includes("clocked") ? "unclocked" : "clocked";
}

function identityState(cell) {
  if (!cell || cell.present !== true) return null;
  return Array.isArray(cell.failed) && cell.failed.includes("identity") ? "unverified" : "verified";
}

function completenessState(cell) {
  if (!cell || cell.present !== true) return "missing";
  const failed = Array.isArray(cell.failed) ? cell.failed : [];
  if (failed.includes("lookback") || failed.includes("schedule_complete")) return "incomplete";
  return "complete";
}

/** One ledger row for one morning: one entry per declared input, plus the session's own state fields. */
function ledgerRow({ date, cutoff_at_utc, cells, inputs }) {
  const keys = inputs || Object.keys(cells || {});
  const rows = keys.map((key) => {
    const cell = (cells || {})[key] || null;
    return {
      input: key,
      present: Boolean(cell && cell.present === true),
      eligible: Boolean(cell && cell.eligible === true),
      age_seconds: cell && typeof cell.age_hours === "number" ? Math.round(cell.age_hours * 3600) : null,
      clock_state: clockState(cell),
      identity_state: identityState(cell),
      completeness_state: completenessState(cell),
      reason_code: cell ? cell.code || null : "missing_value",
      ...(cell && cell.freshness_rule ? { freshness_rule: cell.freshness_rule, schedule_codes: cell.schedule_codes || [] } : {}),
    };
  });
  const present = rows.filter((row) => row.present).length;
  const eligible = rows.filter((row) => row.eligible).length;
  return {
    date,
    cutoff_at_utc: cutoff_at_utc || null,
    inputs: rows,
    // Four independent session-status fields. None is derived from another; the two model-side fields are
    // owned elsewhere and are published as null rather than guessed.
    status_fields: {
      input_completeness: present === rows.length ? "COMPLETE" : present > 0 ? "PARTIAL" : "MISSING",
      input_verification: eligible === rows.length ? "VERIFIED" : eligible > 0 ? "PARTIALLY_VERIFIED" : "UNVERIFIED",
      decision_status: null,
      label_availability: null,
    },
    model_criticality: null,
    note: `decision status and label availability are owned by the model and the outcome record; ${MODEL_CRITICALITY_NOTE}`,
  };
}

/** The whole window: one row per session and the counts a reader checks. */
function ledgerSummary(validation) {
  const rows = (validation.dates || []).map((date) => ledgerRow(date));
  const count = (field, value) => rows.filter((row) => row.status_fields[field] === value).length;
  const reasonCodes = new Map();
  for (const row of rows) {
    for (const input of row.inputs) {
      if (input.eligible) continue;
      reasonCodes.set(input.reason_code, (reasonCodes.get(input.reason_code) || 0) + 1);
    }
  }
  return {
    schema_version: SCHEMA,
    as_of: AS_OF,
    research_only: true,
    source: "the V2 validator's cells (data/usd-layer1-backtester/input-status-v1.json)",
    sessions: rows.length,
    inputs: (validation.inputs || []).map((input) => input.key),
    completeness: { COMPLETE: count("input_completeness", "COMPLETE"), PARTIAL: count("input_completeness", "PARTIAL"), MISSING: count("input_completeness", "MISSING") },
    verification: { VERIFIED: count("input_verification", "VERIFIED"), PARTIALLY_VERIFIED: count("input_verification", "PARTIALLY_VERIFIED"), UNVERIFIED: count("input_verification", "UNVERIFIED") },
    blocked_reason_codes: [...reasonCodes.entries()]
      .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
      .map(([code, cells]) => ({ code, cells })),
    model_criticality: null,
    fields_are_independent:
      "input completeness, input verification, decision status and label availability are four independent fields (all 36 combinations valid); the first two are computed here and the last two are published as null because the model and the outcome record own them",
    rows,
  };
}

module.exports = { SCHEMA, AS_OF, ledgerRow, ledgerSummary };
