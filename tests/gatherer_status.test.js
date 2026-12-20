"use strict";

/**
 * The gatherer status the diagram reads, and the safeguards that keep it honest.
 *
 * The status is a projection of the Historical data panel's own progress block, so these tests pin the two pages
 * together: they cannot answer the same question differently. They also pin the refusals - absent, unreadable,
 * wrong schema, mismatched identity, an `available` claim over incomplete coverage, a future revision inside an
 * earlier session - and the two things a reader is most likely to over-read: a proxy measurement and an
 * unavailable outcome.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  SCHEMA_VERSION,
  STATUS_PATH,
  expectedIdentity,
  requiredSeries,
  buildGathererStatus,
  assessGathererStatus,
} = require("../lib/layer1_backtesting/gatherer_status");
const { buildDataSources } = require("../lib/layer1_backtesting/data_sources");
const { buildCandidateSpec } = require("../lib/layer1_backtesting/model_candidate_spec");
const { buildAdapterRun } = require("../lib/layer1_backtesting/gatherer_adapter");

const ROOT = path.resolve(__dirname, "..");
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));
const clone = (value) => JSON.parse(JSON.stringify(value));

const STATUS = readJson(STATUS_PATH);
const SCREEN = readJson("data/usd-layer1-backtester/backtesting-screen-v1.json");
const GATHERER = readJson("data/usd-layer1-inputs/gatherer-assignment-v1.json");
const WINDOW = readJson("data/usd-layer1-inputs/window-v1.json");
const SPEC_CHECK = readJson("data/usd-layer1-backtester/spec-check-v1.json");
const RETRIEVAL = readJson("data/usd-layer1-backtester/input-retrieval-v1.json");
const CONTRACT = readJson("data/usd-layer1-inputs/contract-v1.json");
const INPUT_STATUS = readJson("data/usd-layer1-backtester/input-status-v1.json");
const ENGINE = readJson("data/usd-layer1-backtester/engine-v1.json");
const RUN = readJson("data/usd-layer1-backtester/run-v1.json");
const CANDIDATE_SPEC = readJson("data/usd-layer1-inputs/model-candidate-spec-v1.json");
const SEAL = readJson("data/usd-layer1-backtester/gatherer/front.v3.seal.json");
const INPUT_PATH = readJson("data/usd-layer1-inputs/gatherer-input-path-v1.json");
const CURRENT_REQUEST = readJson("data/usd-layer1-inputs/usd-25f-collection-request-v1.json");

const expected = expectedIdentity({ gatherer: GATHERER, specCheck: SPEC_CHECK });
const required = requiredSeries(RETRIEVAL);
const period = {
  mode: GATHERER.period.mode,
  start: GATHERER.period.start,
  end: GATHERER.period.end,
  sessions: GATHERER.period.session_starts,
};

function panelFrom(gatherer) {
  const candidateSpec = buildCandidateSpec({ spec: CANDIDATE_SPEC, contract: CONTRACT, status: INPUT_STATUS, window: WINDOW });
  const adapter = buildAdapterRun({ gatherer, contract: CONTRACT, status: INPUT_STATUS, window: WINDOW, candidateSpec });
  return buildDataSources({
    contract: CONTRACT,
    window: WINDOW,
    status: INPUT_STATUS,
    gatherer,
    engine: ENGINE,
    run: RUN,
    retrieval: RETRIEVAL,
    candidateSpec,
    adapter,
  });
}

test("the diagram and the panel read one progress block, not two", () => {
  assert.deepEqual(STATUS.progress, SCREEN.data_sources.progress);
  assert.equal(STATUS.progress.ready, false);
  assert.equal(STATUS.progress.have.sessions_packaged, 6);
  assert.equal(STATUS.progress.period.sessions, 521);
  assert.equal(STATUS.state, "building");
});

test("the status publishes building with a verified deployment, never available", () => {
  assert.equal(STATUS.schema_version, SCHEMA_VERSION);
  assert.equal(STATUS.state, "building");
  assert.match(STATUS.state_note, /6 of 521/);
  assert.equal(assessGathererStatus(STATUS, { expected, required, period }).ok, true);
  // Six sessions of 521 is progress: no required identity is READY over the period.
  assert.equal(STATUS.coverage.required_series, 8);
  assert.equal(STATUS.coverage.ready_series, 0);
  const dgs2 = STATUS.coverage.series.find((entry) => entry.series === "DGS2");
  assert.equal(dgs2.status, "PARTIAL");
  assert.equal(dgs2.sessions, 6);
  assert.equal(dgs2.start, "2026-11-23");
  assert.equal(dgs2.end, "2026-11-30");
  for (const entry of STATUS.coverage.series.filter((row) => row.series !== "DGS2")) {
    assert.equal(entry.status, "MISSING");
    assert.equal(entry.sessions, 0);
    assert.equal(entry.start, null);
  }
  // The deployment is the one claim with named evidence behind it.
  assert.equal(STATUS.deployment.verified, true);
  assert.ok(STATUS.deployment.evidence.some((line) => /Bt1TfA0XXUNqiysi/.test(line)));
  assert.ok(STATUS.deployment.evidence.some((line) => /7536 and 7537/.test(line)));
  assert.match(STATUS.deployment.note, /DISABLED_MANUAL/);
});

test("the identity is the four artefacts' own, compared field by field", () => {
  assert.equal(STATUS.identity.research_specification.id, "USD-L1-LONDON-PIT-CONDITIONAL");
  assert.equal(STATUS.identity.research_specification.version, SPEC_CHECK.spec.specification_version);
  assert.equal(STATUS.identity.research_specification.source_sha256, GATHERER.assignment.source_document_sha256);
  assert.equal(STATUS.identity.gatherer_assignment.version, GATHERER.assignment.version);
  assert.equal(STATUS.identity.executable_model.id, "usd-layer1-challenger-v1");
  assert.equal(STATUS.identity.executable_model.frozen_on, "2026-11-10");
  assert.equal(STATUS.identity.dataset.version, "3");
  assert.match(STATUS.identity.dataset.manifest_sha256, /^[a-f0-9]{64}$/);
});

test("the four session fields stay independent and their counts add up", () => {
  const status = STATUS.session_status;
  assert.equal(status.recorded_sessions, 6);
  assert.equal(status.latest.session_date, "2026-11-30");
  for (const [field, row] of Object.entries(status.counts)) {
    const total = Object.values(row).reduce((sum, value) => sum + value, 0);
    assert.equal(total, 6, `${field} does not sum to the recorded sessions`);
  }
  // The label was never recorded, so it is PENDING; it is not inferred from the no-call decision.
  assert.equal(status.latest.label_availability, "PENDING");
  assert.equal(status.counts.label_availability.PENDING, 6);
  assert.equal(status.latest.decision_status, "NO_CALL");
  assert.equal(status.counts.decision_status.NO_CALL, 6);
  assert.equal(status.counts.input_verification.PARTIALLY_VERIFIED, 6);
});

test("absent, unreadable, wrong-schema and mismatched evidence are refused", () => {
  const bad = (doc) => assessGathererStatus(doc, { expected, required, period });
  assert.equal(bad(null).ok, false);
  assert.match(bad(null).problems.join(), /absent or is not an object/);
  assert.equal(bad("not a status").ok, false);
  const empty = bad({});
  assert.equal(empty.ok, false);
  assert.match(empty.problems.join(), /schema_version/);
  const wrongSchema = clone(STATUS);
  wrongSchema.schema_version = "usd-l1-input-gatherer-status-v1";
  assert.match(bad(wrongSchema).problems.join(), /expected usd-l1-input-gatherer-status-v2/);
  const wrongModel = clone(STATUS);
  wrongModel.identity.executable_model.version = "usd-layer1-challenger-v2";
  assert.match(bad(wrongModel).problems.join(), /executable_model\.version/);
  const padded = clone(STATUS);
  padded.identity.gatherer_assignment.version = `${GATHERER.assignment.version} `;
  assert.match(bad(padded).problems.join(), /gatherer_assignment\.version/);
  const missingField = clone(STATUS);
  delete missingField.identity.research_specification.version;
  assert.match(bad(missingField).problems.join(), /research_specification\.version is not published/);
  const wrongPeriod = clone(STATUS);
  wrongPeriod.period.sessions = 725;
  assert.match(bad(wrongPeriod).problems.join(), /period\.sessions/);
});

test("an available claim over incomplete coverage is refused, however green its state word", () => {
  const claimed = clone(STATUS);
  claimed.state = "available";
  const problems = assessGathererStatus(claimed, { expected, required, period }).problems.join("; ");
  assert.match(problems, /state available while a required series is not READY/);
  // A verified deployment cannot carry a dataset claim on its own either.
  const unverified = clone(STATUS);
  unverified.state = "available";
  unverified.deployment = { verified: false, evidence: [] };
  const unverifiedProblems = assessGathererStatus(unverified, { expected, required, period }).problems.join("; ");
  assert.match(unverifiedProblems, /without a verified deployment/);
});

test("a future revision inside an earlier session fails the panel's own check", () => {
  // The published evidence is clean: every observation is dated on or before the session it feeds.
  for (const row of GATHERER.runtime_evidence.per_session_status) {
    assert.ok(row.observation_date <= row.session_date, `${row.session_date} reads a later observation`);
  }
  const mutated = clone(GATHERER);
  mutated.runtime_evidence.per_session_status[0].observation_date = "2026-12-01";
  const panel = panelFrom(mutated);
  assert.ok(panel.checks.failed.includes("future_revisions_cannot_enter_earlier_sessions"));
});

test("an unchanged but still-current release is a complete session, not missing data", () => {
  const counts = GATHERER.runtime_evidence.manifest.window.status_counts;
  assert.equal(counts.PUBLISHED_CURRENT, 4);
  assert.equal(counts.PREVIOUS_RELEASE_STILL_CURRENT, 2);
  assert.equal(counts.PUBLISHED_CURRENT + counts.PREVIOUS_RELEASE_STILL_CURRENT, 6);
  for (const row of GATHERER.runtime_evidence.per_session_status) assert.equal(row.status, "complete");
  const check = SCREEN.data_sources.checks.results.find((result) => result.check === "unchanged_current_release_is_not_missing");
  assert.equal(check.holds, true);
  const mutated = clone(GATHERER);
  mutated.runtime_evidence.per_session_status[1].status = "missing";
  const broken = panelFrom(mutated);
  assert.ok(broken.checks.failed.includes("unchanged_current_release_is_not_missing"));
});

test("no value is invented, and no fallback decision rule is published", () => {
  for (const row of GATHERER.runtime_evidence.per_session_status) {
    assert.equal(typeof row.value, "number");
    assert.ok(row.observation_date, `${row.session_date} has a value without an observation`);
  }
  assert.equal(Object.prototype.hasOwnProperty.call(GATHERER, "fallback"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(STATUS, "fallback"), false);
  assert.equal(SCREEN.data_sources.adapter_run.cannot_produce_a_call, true);
  assert.equal(SCREEN.data_sources.checks.failed.includes("no_invented_values_or_fallback_rule"), false);
});

test("an unavailable outcome is not a no-call, and neither is a win", () => {
  const outcomes = STATUS.progress.results.outcomes;
  assert.equal(outcomes.unavailable, 515);
  assert.equal(outcomes.no_call, 6);
  assert.equal(outcomes.directional_call, 0);
  assert.equal(outcomes.no_call + outcomes.unavailable + outcomes.directional_call, outcomes.total);
  assert.equal(STATUS.progress.results.scored.combined, 0);
  assert.deepEqual(STATUS.progress.results.win_rate_pct, { verified: null, unverified: null, combined: null });
  assert.match(STATUS.progress.results.note, /null over a zero denominator/);
});

test("the status is a projection: rebuilding it from the panel and the seal reproduces the committed file", () => {
  const rebuilt = buildGathererStatus({
    gatherer: GATHERER,
    contract: CONTRACT,
    window: WINDOW,
    specCheck: SPEC_CHECK,
    retrieval: RETRIEVAL,
    panel: SCREEN.data_sources,
    seal: SEAL,
    inputPath: INPUT_PATH,
    currentRequest: CURRENT_REQUEST,
  });
  assert.deepEqual(rebuilt, STATUS);
});

test("stored evidence, current requested coverage and last version read stay apart, and drift is refused", () => {
  const scopes = STATUS.evidence_scopes;
  assert.equal(scopes.stored_historical_evidence.dataset.version, "3");
  assert.equal(scopes.stored_historical_evidence.dataset.sessions_packaged, 6);
  assert.equal(scopes.stored_historical_evidence.dataset.set_sha256, SEAL.storage.set_sha256);
  assert.equal(scopes.current_requested_coverage.request.content_sha256, CURRENT_REQUEST.request_sha256);
  assert.equal(scopes.current_requested_coverage.sessions, 521);
  assert.equal(scopes.current_requested_coverage.factors, 25);
  assert.equal(scopes.current_requested_coverage.requirements, 62);
  assert.equal(scopes.current_requested_coverage.status, "PENDING_MODEL_APPROVAL");
  assert.equal(scopes.current_requested_coverage.ready_sessions, 0);
  assert.equal(scopes.current_requested_coverage.delivered_private.version, 8);
  assert.equal(scopes.current_requested_coverage.delivered_private.published_to_engine, false);
  assert.equal(scopes.current_requested_coverage.delivered_private.published_as_current_readiness, false);
  assert.equal(scopes.last_version_actually_read.version, 3);
  assert.equal(scopes.last_version_actually_read.packages, 6);
  assert.equal(scopes.last_version_actually_read.sessions, 6);
  assert.equal(scopes.last_version_actually_read.source, "data/usd-layer1-inputs/gatherer-input-path-v1.json");
  // The nine-input exercise's per-input counts are labelled and never become stored-dataset coverage.
  assert.equal(STATUS.progress.measurement_scope.kind, "historical_nine_input_exercise");
  const gold = STATUS.progress.missing.series.find((row) => row.id === "lbma_gold_pm_usd");
  assert.equal(gold.sessions, null);
  assert.match(gold.reason, /the audit measures XAU\/USD/);
  for (const row of STATUS.progress.missing.series) {
    if (/^the audit measures /.test(String(row.reason || ""))) assert.equal(row.sessions, null);
  }
  const ok = assessGathererStatus(STATUS, { expected, required, period, inputPath: INPUT_PATH, currentRequest: CURRENT_REQUEST });
  assert.equal(ok.ok, true, ok.problems.join("; "));

  const badRead = clone(STATUS);
  badRead.evidence_scopes.last_version_actually_read.version = 8;
  assert.match(
    assessGathererStatus(badRead, { expected, required, period, inputPath: INPUT_PATH, currentRequest: CURRENT_REQUEST }).problems.join("; "),
    /last_version_actually_read\.version/
  );
  const published = clone(STATUS);
  published.evidence_scopes.current_requested_coverage.delivered_private.published_as_current_readiness = true;
  assert.match(
    assessGathererStatus(published, { expected, required, period, inputPath: INPUT_PATH, currentRequest: CURRENT_REQUEST }).problems.join("; "),
    /publishes v8 as current readiness/
  );
  const wrongRequest = clone(STATUS);
  wrongRequest.evidence_scopes.current_requested_coverage.request.content_sha256 = "0".repeat(64);
  assert.match(
    assessGathererStatus(wrongRequest, { expected, required, period, inputPath: INPUT_PATH, currentRequest: CURRENT_REQUEST }).problems.join("; "),
    /does not match the committed request/
  );
  const proxyAsCoverage = clone(STATUS);
  proxyAsCoverage.progress.missing.series.find((row) => row.id === "lbma_gold_pm_usd").sessions = 514;
  assert.match(
    assessGathererStatus(proxyAsCoverage, { expected, required, period }).problems.join("; "),
    /proxy is not coverage/
  );
});
