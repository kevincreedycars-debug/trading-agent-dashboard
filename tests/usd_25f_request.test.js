"use strict";

/**
 * The current USD Layer 1 25-factor collection request.
 *
 * These tests pin the request to the artefacts it is drawn from: 521 sessions from 2024-12-02 to 2026-11-30 with
 * a 05:00 Europe/London decision, all 25 factor IDs traced to required observations, the 62 prior requirements
 * reconciled, model approval recorded as pending and never inferred, outcome prices kept apart from factor inputs,
 * the prior DGS2 request preserved by reference, the fingerprint reproducible and wrong model or request versions
 * refused. They also exercise the dry-run plan: an identical request reuses eligible evidence without downloads,
 * and one underlying gap shared by several factors creates one work item.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const {
  REQUEST_PATH,
  fingerprintOf,
  buildRequest,
  assessRequest,
  checkRequestBinding,
  planWorkItems,
} = require("../lib/layer1_backtesting/usd_25f_request");
const { inputs, references } = require("../scripts/build_usd_25f_request");

const ROOT = path.join(__dirname, "..");
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));
const clone = (value) => JSON.parse(JSON.stringify(value));
const sha256Bytes = (buffer) => crypto.createHash("sha256").update(buffer).digest("hex");

const SOURCE = inputs();
const REQUEST = buildRequest(SOURCE);
const COMMITTED = readJson(REQUEST_PATH);

test("the request is versioned, fingerprinted, pending approval and keeps collection off", () => {
  assert.equal(COMMITTED.schema_version, "usd-l1-25f-collection-request-v1");
  assert.equal(COMMITTED.request_id, "usd-25f-collection-request");
  assert.equal(COMMITTED.version, 1);
  assert.equal(COMMITTED.request_sha256, fingerprintOf(COMMITTED));
  assert.deepEqual(COMMITTED, REQUEST);
  assert.equal(COMMITTED.research_only, true);
  assert.equal(COMMITTED.status, "PENDING_MODEL_APPROVAL");
  assert.equal(COMMITTED.collected, false);
  assert.equal(COMMITTED.collection_authorised, false);
  assert.equal(COMMITTED.inventory_comparison_permitted, true);
  const binding = checkRequestBinding(COMMITTED, {
    request_id: "usd-25f-collection-request",
    version: 1,
    content_sha256: COMMITTED.request_sha256,
    model_key: "usd_l1_25f_h1",
    model_version: "USD-L1-25F-H1-v0.1.0",
  });
  assert.deepEqual(binding, { ok: true, codes: [] });
  const assessment = assessRequest(COMMITTED, { windowDoc: SOURCE.windowDoc, v8Summary: SOURCE.v8Summary });
  assert.equal(assessment.ok, true, assessment.problems.join("; "));
});

test("the dates and decision clock are exact and the model selection stays pending", () => {
  assert.equal(COMMITTED.dates.requested.start, "2024-12-01");
  assert.equal(COMMITTED.dates.requested.end, "2026-11-30");
  assert.equal(COMMITTED.dates.sessions.first, "2024-12-02");
  assert.equal(COMMITTED.dates.sessions.last, "2026-11-30");
  assert.equal(COMMITTED.dates.sessions.count, 521);
  assert.equal(COMMITTED.dates.decision.local, "05:00");
  assert.equal(COMMITTED.dates.decision.zone, "Europe/London");
  assert.equal(COMMITTED.dates.lookback.collection_lead_days, 30);
  assert.equal(COMMITTED.dates.lookback.collection_lead_start, "2024-11-04");
  assert.equal(COMMITTED.dates.outcome_coverage.sessions_with_outcome, 486);
  assert.equal(COMMITTED.dates.outcome_coverage.sessions_without_outcome, 35);
  const selection = COMMITTED.subject.model_selection;
  assert.equal(selection.state, "PENDING");
  assert.equal(selection.pa1_signed, false);
  assert.equal(selection.selected_executable, null);
  assert.equal(selection.frozen_rule_version, null);
  assert.equal(COMMITTED.subject.approval.approved_factor_rules, 0);
  assert.equal(COMMITTED.subject.approval.source_accepted, 0);
  assert.equal(COMMITTED.subject.approval.rulebook_v1.status, "FROZEN_EXPERIMENTAL");
  assert.equal(COMMITTED.subject.approval.rulebook_v2_draft.status, "DRAFT_UNAPPROVED_NOT_FROZEN");
  assert.equal(COMMITTED.subject.approval.rulebook_v2_draft.engine_consumable, false);
  assert.equal(COMMITTED.subject.bt002.advanced, false);
});

test("the 25-row mapping traces every factor to observations, timing, lookback, missing rule and an unapproved rule", () => {
  assert.equal(COMMITTED.factors.length, 25);
  assert.deepEqual(
    COMMITTED.factors.map((row) => row.factor_id),
    Array.from({ length: 25 }, (_, index) => `F${index + 1}`)
  );
  for (const row of COMMITTED.factors) {
    assert.equal(row.optional, false, `${row.factor_id} is marked optional`);
    assert.ok(row.chain_id && row.chain_label, `${row.factor_id} has no chain`);
    assert.ok(row.requirement_ids.length > 0, `${row.factor_id} names no requirement`);
    assert.ok(row.required_observations.length > 0, `${row.factor_id} names no observation`);
    assert.equal(row.timing.decision_cutoff_local, "05:00");
    assert.equal(row.timing.decision_cutoff_zone, "Europe/London");
    assert.ok(row.lookback);
    assert.match(row.missing_data_rule, /absent is not zero/);
    assert.equal(row.rule_trace.approved, false);
    assert.equal(row.rule_trace.rulebook_v1.status, "FROZEN_EXPERIMENTAL");
    assert.equal(row.rule_trace.rulebook_v2_draft.approved, false);
    assert.equal(row.rule_trace.rulebook_v2_draft.engine_consumable, false);
    assert.equal(row.evidence.dataset_version, 8);
    assert.equal(row.evidence.factor_ready, false);
    assert.ok(row.unresolved.codes.includes("RULE_NOT_APPROVED"));
  }
  const unmapped = COMMITTED.factors.filter((row) => row.unmapped).map((row) => row.factor_id);
  assert.deepEqual(unmapped, ["F7", "F8", "F9", "F12", "F13", "F16", "F17", "F21", "F22", "F25"]);
  const modelOnly = COMMITTED.factors.filter((row) => row.category === "model_only_rule").map((row) => row.factor_id);
  assert.deepEqual(modelOnly, ["F9", "F17"]);
  const qqq = COMMITTED.factors.find((row) => row.factor_id === "F10");
  assert.equal(qqq.mapped_model_input, "qqq");
  assert.ok(qqq.evidence.reason_codes.includes("INSTRUMENT_MISMATCH"));
  assert.ok(qqq.evidence.reason_codes.includes("PERMISSION_UNVERIFIED"));
  // 25 factors are not 25 sources, and the unmapped factors are not optional.
  assert.equal(COMMITTED.sources.factor_count, 25);
  assert.equal(COMMITTED.sources.distinct_source_ids, 16);
  assert.equal(COMMITTED.sources.routes_in_feed, 14);
  assert.match(COMMITTED.sources.note, /25 factors are not 25 sources/);
  assert.ok(COMMITTED.sources.by_source_id.vix_cboe.includes("F1"));
  assert.ok(COMMITTED.sources.by_source_id.fed_h15.length > 1);
});

test("all 62 prior requirements are reconciled: 25 by chain, 37 assignment-level, none dropped", () => {
  const reconciliation = COMMITTED.requirements_reconciliation;
  assert.equal(reconciliation.total, 62);
  assert.deepEqual(reconciliation.by_status, { UNRESOLVED: 36, FIXED: 25, CONDITIONAL: 1 });
  assert.equal(reconciliation.chains, 25);
  assert.equal(reconciliation.requirements_with_chain, 25);
  assert.equal(reconciliation.requirements_without_chain, 37);
  assert.equal(reconciliation.with_chain.length, 25);
  assert.equal(reconciliation.without_chain.length, 37);
  for (const row of reconciliation.with_chain) {
    assert.equal(row.factor_ids.length, 1, `${row.id} maps to ${row.factor_ids.join(",")}`);
    assert.ok(COMMITTED.factors.some((factor) => factor.factor_id === row.factor_ids[0]));
  }
  assert.ok(reconciliation.without_chain.some((row) => row.id === "TGT-01"));
  assert.ok(reconciliation.without_chain.some((row) => row.id === "X-12"));
  assert.match(reconciliation.rule, /None is dropped and none is treated as optional/);
});

test("outcome prices are separate from factor inputs, prior request preserved, delivery distinguished", () => {
  assert.equal(COMMITTED.outcome_prices.role.startsWith("scoring only"), true);
  assert.equal(COMMITTED.outcome_prices.coverage.sessions_with_outcome, 486);
  assert.equal(COMMITTED.outcome_prices.coverage.sessions_without_outcome, 35);
  assert.deepEqual(
    COMMITTED.outcome_prices.markets_on_tape.map((entry) => entry.market),
    ["DXY", "EURUSD", "XAUUSD"]
  );
  assert.deepEqual(COMMITTED.outcome_prices.markets_absent_from_run_record, ["XAGUSD", "BTCUSD", "WTIUSD", "GBPUSD"]);
  assert.ok(!COMMITTED.factors.some((factor) => factor.required_observations.some((obs) => /outcome/i.test(obs.kind))));
  const prior = COMMITTED.previous_requests[0];
  assert.equal(prior.path, "data/usd-layer1-inputs/gatherer-collection-request-v1.json");
  assert.equal(prior.preserved, true);
  assert.equal(prior.request_sha256, SOURCE.priorRequest.request_sha256);
  assert.match(prior.note, /not widened to any other series/);
  assert.equal(COMMITTED.quarantined_inputs.length, 1);
  assert.equal(COMMITTED.quarantined_inputs[0].observation_id, "input:qqq");
  assert.equal(COMMITTED.quarantined_inputs[0].state, "QUARANTINED");
  assert.equal(COMMITTED.quarantined_inputs[0].approved, false);
  assert.equal(COMMITTED.quarantined_inputs[0].relabelled, false);
  assert.equal(COMMITTED.quarantined_inputs[0].proxy_approved, false);
  assert.equal(COMMITTED.calendar_evidence.bundle_present, false);
  assert.equal(COMMITTED.calendar_evidence.vacuous_digest_match, true);
  assert.equal(COMMITTED.calendar_evidence.rows_unverified, 35);
  assert.equal(COMMITTED.calendar_evidence.unresolved_source_session_pairs, 60);
  assert.equal(COMMITTED.calendar_evidence.no_forced_ninth_bundle, true);
  assert.equal(COMMITTED.delivered_dataset.private_delivery.version, 8);
  assert.equal(COMMITTED.delivered_dataset.private_delivery.bundles_present, 8);
  assert.equal(COMMITTED.delivered_dataset.private_delivery.bundles_expected, 9);
  assert.equal(COMMITTED.delivered_dataset.private_delivery.calendar_present, false);
  assert.equal(COMMITTED.delivered_dataset.engine_last_read.version, 3);
  assert.equal(COMMITTED.delivered_dataset.engine_last_read.sessions, 6);
  assert.match(COMMITTED.delivered_dataset.rule, /not published as current 25-factor readiness/);
  assert.equal(COMMITTED.recipient.dispatch.state, "UNSENT");
  assert.equal(COMMITTED.recipient.dispatch.worker_created, false);
  assert.equal(COMMITTED.gaps.length, 19);
  assert.deepEqual(COMMITTED.gaps.map((gap) => gap.id), Array.from({ length: 19 }, (_, index) => `G${index + 1}`));
});

test("a wrong model, request version, fingerprint or an early approval is refused", () => {
  const wrongVersion = clone(COMMITTED);
  wrongVersion.version = 2;
  wrongVersion.request_sha256 = fingerprintOf(wrongVersion);
  const versionCheck = assessRequest(wrongVersion, { windowDoc: SOURCE.windowDoc, v8Summary: SOURCE.v8Summary });
  assert.equal(versionCheck.ok, false);
  assert.match(versionCheck.problems.join("; "), /version is 2, expected 1/);
  assert.match(versionCheck.problems.join("; "), /WRONG_REQUEST_VERSION/);

  const wrongModel = clone(COMMITTED);
  wrongModel.subject.research.package_version = "USD-L1-25F-H1-v9";
  wrongModel.request_sha256 = fingerprintOf(wrongModel);
  const modelCheck = assessRequest(wrongModel, { windowDoc: SOURCE.windowDoc, v8Summary: SOURCE.v8Summary });
  assert.equal(modelCheck.ok, false);
  assert.match(modelCheck.problems.join("; "), /WRONG_MODEL_VERSION/);

  const signed = clone(COMMITTED);
  signed.subject.model_selection.pa1_signed = true;
  signed.subject.model_selection.selected_executable = "usd-layer1-challenger-v1";
  signed.request_sha256 = fingerprintOf(signed);
  const signedCheck = assessRequest(signed, { windowDoc: SOURCE.windowDoc, v8Summary: SOURCE.v8Summary });
  assert.equal(signedCheck.ok, false);
  assert.match(signedCheck.problems.join("; "), /MODEL_APPROVAL_NOT_PENDING/);
  assert.match(signedCheck.problems.join("; "), /PA-1 is signed/);

  const tampered = clone(COMMITTED);
  tampered.dates.sessions.count = 520;
  assert.match(assessRequest(tampered, {}).problems.join("; "), /fingerprint does not reproduce/);
  // A wrong request id or version is refused before any evidence is gated.
  assert.deepEqual(checkRequestBinding(COMMITTED, { request_id: "other-request" }).codes, ["WRONG_REQUEST_ID"]);
  assert.deepEqual(checkRequestBinding(COMMITTED, { version: 2 }).codes, ["WRONG_REQUEST_VERSION"]);
  assert.deepEqual(checkRequestBinding(COMMITTED, { model_key: "usd-layer1-challenger-v1" }).codes, ["WRONG_MODEL"]);
});

test("an identical request reuses eligible evidence without downloads", () => {
  const observations = Object.fromEntries(
    COMMITTED.observations.map((observation) => [
      observation.id,
      { state: "eligible", evidence_ref: `private/${observation.id}.json`, evidence_sha256: "a".repeat(64) },
    ])
  );
  const plan = planWorkItems({
    request: COMMITTED,
    inventory: { applied_request_sha256: COMMITTED.request_sha256, observations },
  });
  assert.equal(plan.identical_request, true);
  assert.equal(plan.downloads, 0);
  assert.equal(plan.reused.length, COMMITTED.observations.length);
  assert.equal(plan.work_items.length, 0);
  assert.equal(plan.counts.reused, COMMITTED.observations.length);
  assert.match(plan.what_this_is_not, /dry-run plan only/);

  // Evidence not bound to this fingerprint is never reused; it becomes unverified work.
  const mismatched = planWorkItems({
    request: COMMITTED,
    inventory: { applied_request_sha256: "0".repeat(64), observations },
  });
  assert.equal(mismatched.identical_request, false);
  assert.equal(mismatched.downloads, 0);
  assert.equal(mismatched.reused.length, 0);
  assert.equal(mismatched.work_items.length, COMMITTED.observations.length);
  assert.ok(mismatched.work_items.every((item) => item.state === "unverified"));
});

test("one underlying gap shared by several factors creates one work item", () => {
  const observations = Object.fromEntries(
    COMMITTED.observations.map((observation) => [observation.id, { state: "eligible" }])
  );
  observations["input:vix"] = { state: "missing", reason: "35 sessions have no VIX print" };
  observations["input:calendar"] = { state: "missing", reason: "calendar bundle absent from v8" };
  observations["req:first-actual"] = { state: "claimed", claimed_by: "usd-25f-calendar" };
  const plan = planWorkItems({
    request: COMMITTED,
    inventory: { applied_request_sha256: COMMITTED.request_sha256, observations },
  });
  const byId = Object.fromEntries(plan.work_items.map((item) => [item.work_item_id, item]));
  assert.equal(plan.work_items.length, 3);
  assert.deepEqual(byId["work:input:vix"].blocks_factors, ["F1", "F14", "F15"]);
  assert.equal(byId["work:input:vix"].shared_by_factor_count, 3);
  assert.deepEqual(byId["work:input:calendar"].blocks_factors, ["F23", "F24"]);
  assert.equal(byId["work:input:calendar"].state, "missing");
  assert.deepEqual(byId["work:req:first-actual"].blocks_factors, ["F7", "F25"]);
  assert.equal(byId["work:req:first-actual"].state, "already_claimed");
  assert.equal(plan.counts.missing, 2);
  assert.equal(plan.counts.already_claimed, 1);
  // No factor gets its own duplicate work item for the same underlying observation.
  const emitted = plan.work_items.map((item) => item.observation_id);
  assert.equal(new Set(emitted).size, emitted.length);
});

test("two different request IDs sharing an observation with partially overlapping dates do not reuse each other's evidence", () => {
  const https = require("node:https");
  const requestA = clone(COMMITTED);
  requestA.request_id = "usd-25f-collection-request-a";
  requestA.dates.sessions = { ...requestA.dates.sessions, first: "2024-12-02", last: "2025-06-30", count: 150 };
  requestA.request_sha256 = fingerprintOf(requestA);
  const requestB = clone(COMMITTED);
  requestB.request_id = "usd-25f-collection-request-b";
  requestB.dates.sessions = { ...requestB.dates.sessions, first: "2025-01-02", last: "2026-11-30", count: 371 };
  requestB.request_sha256 = fingerprintOf(requestB);
  assert.notEqual(requestA.request_sha256, requestB.request_sha256);

  // Evidence for A covers only A's 150 sessions; both requests need input:vix, which F1, F14 and F15 share.
  const evidenceForA = {
    state: "eligible",
    request_sha256: requestA.request_sha256,
    evidence_ref: ".local/staging/usd-25f/vix-a.json",
    evidence_sha256: "e".repeat(64),
    covered_sessions: 150,
    dates: { start: "2024-12-02", end: "2025-06-30" },
  };
  const planA = planWorkItems({
    request: requestA,
    inventory: { applied_request_sha256: requestA.request_sha256, observations: { "input:vix": evidenceForA } },
  });
  assert.equal(planA.reused.length, 1);
  assert.equal(planA.reused[0].observation_id, "input:vix");
  assert.deepEqual(planA.reused[0].factors, ["F1", "F14", "F15"]);

  // Binding the same partial entry to B does not make it reusable for B's longer, overlapping window.
  const planBPartial = planWorkItems({
    request: requestB,
    inventory: {
      applied_request_sha256: requestB.request_sha256,
      observations: { "input:vix": { ...evidenceForA, request_sha256: requestB.request_sha256 } },
    },
  });
  assert.equal(planBPartial.reused.length, 0);
  const partial = planBPartial.work_items.find((item) => item.observation_id === "input:vix");
  assert.ok(partial, "the partial observation becomes one work item");
  assert.equal(partial.state, "unverified");
  assert.match(partial.reason, /partial date coverage/);
  assert.equal(partial.coverage.full, false);
  assert.deepEqual(partial.blocks_factors, ["F1", "F14", "F15"]);
  assert.equal(planBPartial.work_items.filter((item) => item.observation_id === "input:vix").length, 1);

  // A's inventory applied to A's fingerprint is never reused by request B even when dates would line up.
  const planBCross = planWorkItems({
    request: requestB,
    inventory: { applied_request_sha256: requestA.request_sha256, observations: { "input:vix": evidenceForA } },
  });
  assert.equal(planBCross.identical_request, false);
  assert.equal(planBCross.reused.length, 0);

  // Full coverage bound to B does reuse, still with zero provider calls.
  let providerCalls = 0;
  const originalFetch = globalThis.fetch;
  const originalGet = https.get;
  const originalRequest = https.request;
  globalThis.fetch = () => { providerCalls += 1; throw new Error("network is not permitted"); };
  https.get = () => { providerCalls += 1; throw new Error("network is not permitted"); };
  https.request = () => { providerCalls += 1; throw new Error("network is not permitted"); };
  try {
    const full = planWorkItems({
      request: requestB,
      inventory: {
        applied_request_sha256: requestB.request_sha256,
        observations: {
          "input:vix": {
            ...evidenceForA,
            request_sha256: requestB.request_sha256,
            covered_sessions: 371,
            dates: { start: "2025-01-02", end: "2026-11-30" },
          },
        },
      },
    });
    assert.equal(full.downloads, 0);
    assert.equal(full.reused.length, 1);
    assert.equal(full.reused[0].coverage.full, true);
  } finally {
    globalThis.fetch = originalFetch;
    https.get = originalGet;
    https.request = originalRequest;
  }
  assert.equal(providerCalls, 0, "planning performs no provider call");
});

test("every reference is byte-pinned and hashes to its recorded digest", () => {
  // The fingerprint is computed over nine reference digests taken from the bytes on disk. Without a
  // .gitattributes rule a Windows checkout converts the line endings and reports a second digest for unchanged
  // content: on 2026-12-20 the gatherer worktree (core.autocrlf=true) handed the rulebook v2 draft back as CRLF
  // and reproduced fingerprint 9b59690c...6416 instead of 4e223978...3f9f. So each reference must resolve to a
  // rule that pins its bytes (text unset = LF, eol=crlf = CRLF), and the pinned bytes must still hash to the
  // digest the request records.
  const paths = references().map((row) => row.path);
  const resolved = execFileSync("git", ["check-attr", "text", "eol", "--", ...paths], { cwd: ROOT, encoding: "utf8" });
  const attributes = new Map();
  for (const line of resolved.split(/\r?\n/).filter(Boolean)) {
    const [file, name, value] = line.split(": ").map((part) => part.trim());
    if (!attributes.has(file)) attributes.set(file, {});
    attributes.get(file)[name] = value;
  }
  for (const reference of references()) {
    const { text: pinnedText, eol } = attributes.get(reference.path) || {};
    assert.ok(
      pinnedText === "unset" || eol === "crlf",
      `${reference.path} has no byte-pinning rule (text=${pinnedText}, eol=${eol})`
    );
    const lf = fs.readFileSync(path.join(ROOT, reference.path), "utf8").replace(/\r\n/g, "\n");
    const bytes = pinnedText === "unset" ? lf : lf.replace(/\n/g, "\r\n");
    assert.equal(sha256Bytes(Buffer.from(bytes, "utf8")), reference.sha256, `${reference.path} digest under its rule`);
    const recorded = COMMITTED.research_references.find((row) => row.path === reference.path);
    assert.equal(recorded.sha256, reference.sha256, `${reference.path} recorded digest`);
  }
  assert.equal(COMMITTED.request_sha256, "4e2239783e8f0ca187d138a1d8440ff802b80fec1ba0538f10934345046c3f9f");
  assert.equal(REQUEST.request_sha256, COMMITTED.request_sha256, "a fresh build reproduces the fingerprint");
});
