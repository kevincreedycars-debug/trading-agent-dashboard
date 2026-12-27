"use strict";

/**
 * Read-only inventory comparison: the 521 dated starts, the 25-row factor summary, grouped work items,
 * separated outcomes, the environment gap and zero provider calls. Fixtures are synthetic metadata only:
 * no raw market value is created or copied, and the real private comparison is built by the script.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  COMPARISON_SCHEMA,
  APPROVED_READER,
  buildInventoryComparison,
  assessInventoryComparison,
  renderInventoryComparison,
} = require("../lib/layer1_backtesting/usd_25f_inventory_comparison");

const ROOT = path.join(__dirname, "..");
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));
const REQUEST = readJson("data/usd-layer1-inputs/usd-25f-collection-request-v1.json");
const WINDOW = readJson("data/usd-layer1-inputs/window-v1.json");
const CONTRACT = readJson("data/usd-layer1-inputs/contract-v1.json");
const V8 = readJson("data/usd-layer1-inputs/usd-25f-v8-evidence-summary-v1.json");
const INPUT_PATH = readJson("data/usd-layer1-inputs/gatherer-input-path-v1.json");
const TRACE = readJson("data/usd-layer1-inputs/usd-25f-adjudication-trace-v1.json");

// Synthetic per-input blocked counts; no values are produced.
const BLOCKED = { vix: 0, front: 0, spread: 54, real: 0, broad: 142, ice: 44, gold: 7, qqq: 35, calendar: 521 };
const CODE = { spread: "missing_value", broad: "stale_or_unproven", ice: "missing_value", gold: "missing_value", qqq: "missing_value", calendar: "missing_value" };

function syntheticCells() {
  const dates = WINDOW.sessions.map((session, index) => {
    const blocked = [];
    const cells = {};
    for (const key of Object.keys(BLOCKED)) {
      const eligible = index >= BLOCKED[key];
      const code = eligible ? null : CODE[key] || "missing_value";
      cells[key] = { eligible, code, failed: eligible ? [] : [code] };
      if (!eligible) blocked.push({ input: key, code });
    }
    return { date: session.date, blocked, cells };
  });
  const inputs = Object.keys(BLOCKED).map((key) => ({
    key,
    label: key,
    sessions: 521,
    eligible: 521 - BLOCKED[key],
    blocked: BLOCKED[key],
    code: BLOCKED[key] === 0 ? "evidence_satisfied" : "partial_evidence",
    codes: BLOCKED[key] === 0 ? [] : [{ code: CODE[key] || "missing_value", sessions: BLOCKED[key] }],
    first_blocked: BLOCKED[key] ? WINDOW.sessions[0].date : null,
    last_blocked: BLOCKED[key] ? WINDOW.sessions[BLOCKED[key] - 1].date : null,
  }));
  return { dataset_version: 8, window: { sessions: 521 }, inputs, dates };
}

const CELLS = syntheticCells();
const FACTOR_COVERAGE = { totals: { factors_ready: 0 } };
const D1 = {
  receipt_id: "d1-fixture",
  counts: { sessions: 521, session_states: { verified_schedule: 162, verified_no_releases: 324, unverified: 35 } },
  unverified_sessions_and_missing_evidence: { session_level_unverified_count: 35, source_session_unverified_count: 60 },
};
const D4 = {
  receipt_id: "d4-fixture",
  ten_observation_read: { dates: ["2024-12-02"], observations_count: 10 },
  workbook: { in_window_observation_dates: 498, identity_ACMTP10_equals_ACMY10_minus_ACMRNY10: { violations: 0 } },
  storage_statement: { premium_stored_as_factor_input: false, store_unchanged: true },
};
const ENVIRONMENT = {
  state: "INACCESSIBLE_LOCAL_ENV",
  network_calls: 0,
  secrets_printed: false,
  credential_locations: [{ check: "process.env.SUPABASE_SERVICE_ROLE_KEY", state: "absent" }],
  supabase_store: { state: "INACCESSIBLE_LOCAL_ENV", exact_check: "read public.data_gatherer_current_session_packages", responsible_host: "credential-bearing host" },
  n8n: { state: "INACCESSIBLE_LOCAL_ENV", exact_check: "GET /api/v1/workflows/<id>", responsible_host: "credential-bearing host" },
};

function build() {
  return buildInventoryComparison({
    request: REQUEST,
    windowDoc: WINDOW,
    contract: CONTRACT,
    v8Summary: V8,
    factorCoverage: FACTOR_COVERAGE,
    validationCells: CELLS,
    decisionsTrace: TRACE,
    d1: D1,
    d4: D4,
    inputPath: INPUT_PATH,
    environment: ENVIRONMENT,
    comparisonDate: "2026-12-20",
  });
}


test("the comparison has 521 dated starts at 05:00 Europe/London and a 25-row factor summary", () => {
  const doc = build();
  const assessment = assessInventoryComparison(doc, { windowDoc: WINDOW });
  assert.equal(assessment.ok, true, assessment.problems.join("; "));
  assert.equal(doc.schema_version, COMPARISON_SCHEMA);
  assert.equal(doc.visibility, "private");
  assert.equal(doc.committed, false);
  assert.equal(doc.is_engine_receipt, false);
  assert.equal(doc.approved_reader, APPROVED_READER);
  assert.equal(doc.request.request_sha256, REQUEST.request_sha256);
  assert.equal(doc.request.fingerprint_verified, true);
  assert.equal(doc.dated.length, 521);
  assert.equal(doc.dated[0].date, "2024-12-02");
  assert.equal(doc.dated[0].cutoff_at_utc, WINDOW.sessions[0].cutoff_at_utc);
  assert.equal(doc.dated[520].date, "2026-11-30");
  assert.ok(doc.dated.every((row) => row.cutoff_local === "05:00" && row.cutoff_zone === "Europe/London"));
  const gmt = doc.dated.filter((row) => row.cutoff_offset_abbrev === "GMT").length;
  const bst = doc.dated.filter((row) => row.cutoff_offset_abbrev === "BST").length;
  assert.deepEqual({ GMT: gmt, BST: bst }, REQUEST.dates.decision.cutoff_offsets);
  // A blocked input carries a reason; an eligible input has no code.
  const blockedRow = doc.dated.find((row) => row.blocked_inputs.some((entry) => entry.input === "broad"));
  assert.ok(blockedRow);
  assert.ok(blockedRow.inputs.qqq.eligible === false && blockedRow.inputs.qqq.code === "missing_value");
  assert.equal(doc.dated.find((row) => row.all_eight_scoring_inputs_eligible).inputs.vix.code, null);
  assert.equal(doc.factors.length, 25);
  assert.equal(doc.summary.factor_ready, 0);
  assert.equal(doc.claims_verification.observations.claimed, 80);
  assert.equal(doc.claims_verification.observations.matches, true);
  assert.equal(doc.claims_verification.sources.recomputed_from_factor_evidence, 16);
  assert.equal(doc.claims_verification.sources.matches, true);
  assert.equal(doc.claims_verification.requirements.total, 62);
  assert.ok(doc.claims_verification.observations.shared_observation_count > 0);
});

test("qqq is quarantined, shared gaps are grouped and outcomes stay separate", () => {
  const doc = build();
  const byId = Object.fromEntries(doc.factors.map((row) => [row.factor_id, row]));
  assert.equal(byId.F10.mapping.quarantined, true);
  assert.equal(byId.F10.usable_dates, 0);
  assert.equal(byId.F10.unverified_dates, 486);
  assert.equal(byId.F10.missing_dates, 35);
  assert.ok(byId.F10.blocker.includes("QUARANTINED"));
  assert.equal(byId.F23.mapping.mapped_model_input, "calendar");
  assert.equal(byId.F23.usable_dates, 0);
  assert.ok(byId.F23.blocker.includes("CALENDAR_BUNDLE_ABSENT"));
  assert.ok(byId.F23.blocker.includes("VACUOUS_DIGEST_MATCH"));
  assert.equal(byId.F21.usable_dates, 0);
  assert.equal(byId.F21.missing_dates, 521);
  assert.match(byId.F21.next_action, /State F21's role/);
  assert.ok(byId.F21.required_observations.some((entry) => entry.observation_id === "req:dgs2" && entry.match.input_key === "front"));
  assert.equal(doc.work_items.counts.work_items, 80);
  assert.equal(doc.work_items.downloads, 0);
  assert.equal(doc.work_items.reused.length, 0);
  assert.ok(doc.work_items.shared_work_item_count > 0);
  const vixItem = doc.work_items.items.find((item) => item.observation_id === "input:vix");
  assert.deepEqual(vixItem.blocks_factors, ["F1", "F14", "F15"]);
  assert.equal(vixItem.state, "unverified");
  assert.equal(doc.outcomes.separate_from_factor_inputs, true);
  assert.equal(doc.outcomes.coverage.sessions_without_outcome, 35);
  assert.ok(!JSON.stringify(doc.dated).includes("outcome"));
  assert.equal(doc.holdings.no_overwrite, true);
  assert.equal(doc.holdings.d1.staged_calendar_rows, 0);
  assert.equal(doc.holdings.d4.premium_stored, false);
  assert.equal(doc.lookback_check.checks.lead_is_not_a_lookback_cap, true);
  assert.equal(doc.lookback_check.checks.truncation_detected, false);
  assert.equal(doc.lookback_check.collection_lead_days, 30);
  assert.equal(doc.lookback_check.unmapped_factors_with_unresolved_lookback.length, 10);
  assert.equal(doc.environment.state, "INACCESSIBLE_LOCAL_ENV");
  assert.match(renderInventoryComparison(doc), new RegExp(APPROVED_READER));
});

test("building the comparison performs zero provider calls and the check is pure", () => {
  const https = require("node:https");
  let calls = 0;
  const originalFetch = globalThis.fetch;
  const originalGet = https.get;
  const originalRequest = https.request;
  globalThis.fetch = () => { calls += 1; throw new Error("network is not permitted"); };
  https.get = () => { calls += 1; throw new Error("network is not permitted"); };
  https.request = () => { calls += 1; throw new Error("network is not permitted"); };
  try {
    const doc = build();
    assert.equal(doc.work_items.downloads, 0);
    assert.equal(assessInventoryComparison(doc, { windowDoc: WINDOW }).ok, true);
  } finally {
    globalThis.fetch = originalFetch;
    https.get = originalGet;
    https.request = originalRequest;
  }
  assert.equal(calls, 0, "no provider call is made");
});

test("the environment probe looks for the credential manifest where it is tracked", () => {
  // The probe asked for scripts/config/credential-manifest.json, which never existed in either worktree, and
  // reported the manifest absent from both because of it. The tracked manifest is config/credential-manifest.json.
  const { checkEnvironment } = require("../scripts/build_usd_25f_inventory_comparison");
  const environment = checkEnvironment();
  const files = environment.credential_locations.filter((row) => row.check.startsWith("file:"));
  assert.equal(
    files.some((row) => row.check === "file:scripts/config/credential-manifest.json"),
    false,
    "the legacy wrong path is gone"
  );
  const manifest = files.filter((row) => row.check === "file:config/credential-manifest.json");
  assert.equal(manifest.length, 2, "one presence check per worktree");
  assert.equal(manifest[0].state, "present", "the tracked manifest is present in the dashboard worktree");
  assert.equal(environment.supabase_store.result.includes("absent from both worktrees"), false);
  assert.equal(environment.network_calls, 0);
  assert.equal(environment.secrets_printed, false);
});
