"use strict";

/**
 * The Historical data panel.
 *
 * The panel is generated, not maintained: its rows are the contract's declared series, its required-for column is
 * the contract's own joins, its access column is the gatherer's findings, its collection column is the measured
 * session audit, and its two connection columns are the recorded run's provenance, split by the contract that did the
 * consuming. These tests pin the distinctions that make it readable — approval is not access and not a model rule, a
 * selected-model count is not the cross-model inventory, a legacy consumption is not a connection to the selected
 * model, a component is not the model, a missing measurement is not a zero, and the adapter run is a development run.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  NOT_REPORTED,
  ACCESS_FINDING_BY_SERIES,
  SOURCE_DECISION_BY_SERIES,
  MODEL_RULE_DECISIONS,
  modelScope,
  readinessProblems,
  buildDataSources,
} = require("../lib/layer1_backtesting/data_sources");
const { buildCandidateSpec } = require("../lib/layer1_backtesting/model_candidate_spec");
const { buildAdapterRun, GATE_STATES } = require("../lib/layer1_backtesting/gatherer_adapter");
const { consumeDevelopmentDataset } = require("../lib/layer1_backtesting/gatherer_engine_consumption");

const ROOT = path.resolve(__dirname, "..");
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

const CONTRACT = readJson("data/usd-layer1-inputs/contract-v1.json");
const WINDOW = readJson("data/usd-layer1-inputs/window-v1.json");
const STATUS = readJson("data/usd-layer1-backtester/input-status-v1.json");
const GATHERER = readJson("data/usd-layer1-inputs/gatherer-assignment-v1.json");
const ENGINE = readJson("data/usd-layer1-backtester/engine-v1.json");
const RUN = readJson("data/usd-layer1-backtester/run-v1.json");
const RETRIEVAL = readJson("data/usd-layer1-backtester/input-retrieval-v1.json");
const SPEC = readJson("data/usd-layer1-inputs/model-candidate-spec-v1.json");

const candidateSpec = buildCandidateSpec({ spec: SPEC, contract: CONTRACT, status: STATUS, window: WINDOW });
const adapter = buildAdapterRun({ gatherer: GATHERER, contract: CONTRACT, status: STATUS, window: WINDOW, candidateSpec });
const engineConsumption = consumeDevelopmentDataset({ adapterRun: adapter, contract: CONTRACT, engine: ENGINE });
const PANEL = buildDataSources({
  contract: CONTRACT,
  window: WINDOW,
  status: STATUS,
  gatherer: GATHERER,
  engine: ENGINE,
  run: RUN,
  retrieval: RETRIEVAL,
  candidateSpec,
  adapter,
  engineConsumption,
});

test("the rows are the contract's declared series, one each, with the panel's eight columns", () => {
  assert.equal(PANEL.rows.length, CONTRACT.series.length);
  assert.equal(new Set(PANEL.rows.map((row) => row.id)).size, PANEL.rows.length);
  assert.deepEqual(PANEL.columns, [
    "Source",
    "Required for",
    "Source approval",
    "Access",
    "Collected coverage",
    "Engine connection (selected model)",
    "Legacy run consumption",
    "Blocker / next action",
  ]);
  for (const row of PANEL.rows) {
    assert.ok(row.label && row.provider && row.instrument, `${row.id} needs a label, a provider and an instrument`);
    assert.ok(row.expand.exact_series.includes("→"), `${row.id} needs its exact series`);
    assert.ok(row.expand.evidence.required_from.includes("contract-v1.json"), `${row.id} must say where its requirement came from`);
  }
});

test("the selected model is scoped apart from the cross-model inventory", () => {
  const scope = modelScope(CONTRACT, candidateSpec);
  assert.equal(scope.selected.key, "usd_l1_25f_h1");
  assert.equal(scope.selected.series, 9);
  assert.equal(scope.selected.provisional, true, "U1 is open, so the selection is a proposal");
  assert.equal(scope.union.length, 17);
  assert.equal(PANEL.scope.selected_series.length, 9);
  assert.equal(PANEL.scope.inventory_series.length, 17);
  assert.equal(PANEL.summary.required.series, 17, "the inventory keeps its own denominator");
  assert.equal(PANEL.summary.selected_model.series, 9);
  assert.equal(PANEL.summary.selected_model.collection.denominator, 9);
  assert.equal(PANEL.summary.approval.denominator, 17);
  assert.match(PANEL.summary.required.note, /cross-model inventory/);
  assert.match(PANEL.summary.selected_model.note, /provisional/);
  // The inventory exists so a source stays visible; it is never described as the selected model's requirements.
  assert.match(PANEL.summary.required.scope, /not the selected model/);
});

test("approval is a decision, never an access finding and never a model rule", () => {
  const modelRuleIds = Object.keys(MODEL_RULE_DECISIONS);
  for (const row of PANEL.rows) {
    assert.equal(row.access.is_an_approval, false);
    assert.ok(["approved", "not_confirmed"].includes(row.approval.state), `${row.id} has an unexpected approval state`);
    assert.equal(row.approval.label, "Not yet confirmed");
    assert.equal(row.approval.evidence.review_approves_sources, false);
    assert.equal(row.approval.evidence.approval_evidence_present, false);
    assert.ok(row.approval.owner && row.approval.next_action.length > 30, `${row.id} needs an owner and a next action`);
    for (const id of row.approval.source_decisions) {
      assert.ok(!modelRuleIds.includes(id), `${row.id} files ${id} as a source question`);
    }
  }
  assert.equal(PANEL.summary.approval.approved, 0);
  assert.equal(PANEL.summary.approval.not_confirmed, PANEL.rows.length);
  // U10 is one model-rule decision with one meaning, carried on the rows that feed a book field.
  const withU10 = PANEL.rows.filter((row) => row.model_decisions.some((decision) => decision.id === "U10"));
  assert.ok(withU10.length > 0, "the book's fields carry U10");
  for (const row of withU10) {
    assert.equal(row.model_decisions.find((decision) => decision.id === "U10").owner, "Model definition");
  }
  // It is not in the source-decision table at all, so it cannot be joined as one.
  assert.ok(!Object.values(SOURCE_DECISION_BY_SERIES).some((ids) => ids.includes("U10")));
  assert.ok(!Object.values(SOURCE_DECISION_BY_SERIES).some((ids) => ids.includes("U6")));
});

test("a source with no measurement reports 'Not yet reported' rather than zero", () => {
  const unreported = PANEL.rows.filter((row) => row.collection.state === "not_reported");
  assert.ok(unreported.length > 0, "the panel must have at least one unmeasured source");
  for (const row of unreported) {
    assert.equal(row.collection.sessions, null);
    assert.equal(row.collection.label, NOT_REPORTED);
    if (row.collection.proxy_measurement) {
      assert.match(row.collection.detail, /that is a proxy, not/);
    } else {
      assert.match(row.collection.detail, /nine H1 inputs|carries no measurement/);
    }
  }
});

// The broker DXY tape is measured under the `ice` key on 455 of 521 sessions. It is not the ICE US Dollar Index
// 05:00 London fixing the contract names, so it is published beside the row and never counted as that source.
test("a proxy measurement is published beside the row and never counted as the required source", () => {
  const ice = PANEL.rows.find((row) => row.id === "ice_dxy_0500_fixing");
  assert.ok(ice, "the licensed ICE series must have a row");
  assert.equal(ice.access.state, "absent");
  assert.equal(ice.collection.state, "not_reported");
  assert.equal(ice.collection.sessions, null, "the proxy's sessions must not become this row's coverage");
  assert.equal(ice.collection.share_pct, null);
  assert.equal(ice.collection.proxy_measurement.sessions, 455);
  assert.equal(ice.collection.proxy_measurement.requested, 521);
  assert.equal(ice.collection.proxy_measurement.is_the_contract_instrument, false);
  assert.match(ice.collection.proxy_measurement.instrument, /DXY\.cash/);
  assert.match(ice.collection.detail, /455 of 521/);
  // The measured sessions stay visible, and the substitution warning survives the exclusion.
  assert.ok(ice.contradiction, "the proxy measurement must still carry a substitution warning");
  assert.equal(ice.contradiction.counted_as_coverage, false);
  assert.match(ice.contradiction.what, /cannot be that series/);
  // No summary may have added them: the selected model's collected count is the rows' own, and the
  // substitution is reported as unresolved rather than as eleven of nine.
  assert.equal(
    PANEL.summary.selected_model.collection.denominator,
    PANEL.rows.filter((row) => row.required_for.by_selected_model).length
  );
  assert.equal(
    PANEL.summary.selected_model.collection.not_reported,
    PANEL.rows.filter((row) => row.required_for.by_selected_model && row.collection.state === "not_reported").length
  );
  assert.ok(PANEL.progress.missing.series.some((row) => row.id === "ice_dxy_0500_fixing"));
  assert.ok(PANEL.progress.ready_blockers.some((line) => line.includes("ice_dxy_0500_fixing")));
  assert.equal(PANEL.progress.ready, false);
});

test("a licensed or absent series that still reports sessions carries a substitution warning", () => {
  const flagged = PANEL.rows.filter((row) => row.contradiction);
  assert.ok(flagged.length >= 1, "the licensed ICE series is measured under its own key, so it must say so");
  for (const row of flagged) {
    assert.ok(["absent", "licensed", "refused"].includes(row.access.state));
    assert.equal(row.contradiction.counted_as_coverage, false);
    assert.match(row.contradiction.verdict, /never one alone/);
  }
});

test("the legacy run's consumption is reported as evidence, and never as the selected model's connection", () => {
  const provenance = RUN.provenance.inputs.map((entry) => entry.path);
  const legacy = PANEL.rows.filter((row) => row.legacy_connection.connected);
  assert.equal(legacy.length, 11, "the recorded run consumed eleven of the seventeen series");
  for (const row of legacy) {
    assert.equal(row.legacy_connection.state, "legacy_consumed");
    assert.match(row.legacy_connection.contract, /legacy book/);
    assert.ok(provenance.includes(row.legacy_connection.dataset), `${row.id} names a dataset the run did not list`);
    assert.ok(row.legacy_connection.read_mornings > 0);
    assert.ok(row.legacy_connection.file_digest && row.legacy_connection.file_digest.length === 64);
  }
  assert.equal(PANEL.summary.engine_connected.legacy_run.consumed, 11);
  assert.equal(PANEL.summary.engine_connected.legacy_run.denominator, 17);
  // The selected model has consumed nothing: no run of it exists, so no row may claim a connection.
  const selected = PANEL.rows.filter((row) => row.required_for.by_selected_model);
  assert.equal(selected.length, 9);
  for (const row of selected) {
    assert.equal(row.engine_connection.connected, false, `${row.id} claims a selected-model connection`);
    assert.equal(row.engine_connection.state, "not_yet_consumed");
    assert.equal(row.engine_connection.label, "Not yet consumed");
    assert.ok(row.engine_connection.requires && row.engine_connection.requires.length > 20, `${row.id} must say what a claim needs`);
  }
  assert.equal(PANEL.summary.engine_connected.selected_model.connected, 0);
  assert.equal(PANEL.summary.engine_connected.selected_model.denominator, 9);
  for (const row of PANEL.rows.filter((entry) => !entry.required_for.by_selected_model)) {
    assert.equal(row.engine_connection.state, "not_required");
  }
});

test("the gatherer's package count is matched by identified packages, never rounded into coverage", () => {
  const manifest = GATHERER.runtime_evidence.manifest;
  assert.equal(manifest.packages.count, 6);
  assert.equal(manifest.packages.rows.length, manifest.packages.count);
  for (const pkg of manifest.packages.rows) {
    assert.ok(pkg.package_id && pkg.package_id.startsWith("us_2y_yield-"), `${pkg.session_date} has no package id`);
    assert.equal(pkg.sha256.length, 64);
    assert.equal(pkg.dataset_version, 3);
  }
  assert.equal(manifest.dataset_version, 3);
  assert.deepEqual(manifest.stored_dataset_versions, ["v1", "v2", "v3"]);
  assert.equal(manifest.executions.attempts_recorded, 8);
  assert.equal(manifest.executions.refused.length, 6, "six refusals stay beside two successes");
  const dgs2 = PANEL.components.dgs2;
  assert.equal(dgs2.runtime_reported.packages, 6);
  assert.equal(dgs2.runtime_reported.identities_published, 6);
  assert.equal(dgs2.runtime_reported.sessions_covered, 6);
  assert.equal(dgs2.runtime_reported.dataset_version, 3);
  assert.equal(dgs2.requested_sessions, 521);
  // Six identified packages are not six ready mornings.
  assert.equal(PANEL.components.complete_model_input.ready, 0);
  assert.equal(PANEL.components.complete_model_input.sessions, 521);
  assert.match(dgs2.label, /not model-input coverage/);
});

test("the adapter run is published as a development run that consumes packages and cannot call", () => {
  const run = PANEL.adapter_run;
  assert.equal(run.run_id, "gatherer-adapter-development-run-v1");
  assert.equal(run.development_run, true);
  assert.match(run.label, /development run/);
  assert.match(run.label, /not the engine's input path/);
  assert.equal(run.consumed_packages.length, 6);
  for (const entry of run.consumed_packages) {
    assert.equal(entry.dataset_version, 3);
    assert.ok(entry.package_id && entry.sha256.length === 64);
    assert.equal(entry.series, "h15_dgs2");
    assert.equal(entry.h1_input, "front");
  }
  assert.equal(run.coverage.sessions_read, 6);
  assert.equal(run.coverage.requested_sessions, 521);
  const gate = (id) => run.gates.find((entry) => entry.id === id);
  assert.equal(gate("G1_package_readable").holds, true);
  assert.equal(gate("G2_refuses_out_of_time_values").holds, true);
  assert.equal(gate("G3_missing_inputs").holds, false, "eight of nine inputs are still missing");
  assert.equal(gate("G4_model_definition").holds, false, "the selected model still declares no rule");
  assert.equal(run.cannot_produce_a_call, true);
  // Every gate names one of three states, and only a closed gate stops the import.
  assert.deepEqual(Object.values(GATE_STATES).sort(), ["closed", "held", "open"]);
  for (const entry of run.gates) {
    assert.ok(Object.values(GATE_STATES).includes(entry.state), `${entry.id} names no state`);
    assert.equal(entry.state === "held", entry.holds, `${entry.id} contradicts its own answer`);
    assert.ok(entry.question && entry.evidence && entry.owner && entry.next_action, `${entry.id} is not checkable`);
  }
  assert.deepEqual(run.gates_held, ["G1_package_readable", "G2_refuses_out_of_time_values"]);
  assert.deepEqual(run.gates_closed, ["G3_missing_inputs", "G4_model_definition"]);
  assert.deepEqual(run.gates_open, []);
  assert.equal(run.importable, false, "two closed gates stop the import");
  assert.equal(run.importable, run.gates_closed.length === 0);
  // The workflow record keeps n8n's answer apart from the name its owner wrote, and says so when they disagree.
  const workflow = run.built_from.workflow;
  assert.ok(workflow, "the workflow that produced the packages is published with them");
  assert.equal(typeof workflow.name_says_disabled, "boolean");
  assert.equal(typeof workflow.active_at_request, "boolean");
  assert.equal(workflow.status_conflict, workflow.name_says_disabled && workflow.active_at_request === true);
  assert.ok(workflow.status_label);
  // Both refusals are live: one real absence, one constructed probe dated after the cutoff.
  assert.equal(run.refusals[0].reason, "no_package");
  assert.equal(run.refusals[1].reason, "observation_after_cutoff");
  // The engine's own record still says it consumed no gatherer dataset version.
  assert.equal(PANEL.dataset_versions.gatherer_stored.consumed_by_the_engine, false);
  assert.equal(PANEL.dataset_versions.gatherer_stored.consumed_by_the_adapter.packages, 6);
  assert.equal(PANEL.dataset_versions.gatherer_stored.consumed_by_the_adapter.development_run, true);
  assert.deepEqual(PANEL.dataset_versions.gatherer_stored.consumed_by_the_adapter.dataset_versions, [3]);
});

test("the consumption record shows the engine module reading the stored value and refusing every morning", () => {
  const record = PANEL.engine_consumption;
  assert.ok(record, "the panel publishes the consumption record beside the adapter run");
  assert.equal(record.development_run, true);
  assert.equal(record.read_only, true);
  assert.match(record.label, /development run/);
  assert.match(record.label, /not the engine's run/);
  // The module this run calls is checked against the version the repository publishes.
  assert.equal(record.engine.same_as_published, true);
  assert.equal(record.engine.version, ENGINE.engine_version);
  assert.equal(record.run.sessions_offered, adapter.reads.length);
  assert.equal(record.run.sessions_consumed, 6);
  assert.equal(record.run.sessions_consumed, record.sessions.length);
  assert.equal(record.run.any_call, 0, "a development run over one input may not produce a call");
  assert.equal(record.run.outcomes.blocked, 6);
  assert.equal(record.ok, true);
  for (const session of record.sessions) {
    assert.equal(session.reading.seen, true, `${session.session_date} was not read by the engine's access layer`);
    assert.equal(session.reading.key, "us_2y_yield");
    assert.equal(session.reading.value, session.sent.value, "the engine must read the stored value, not a substitute");
    assert.equal(session.reading.print_date, session.sent.print_date);
    assert.ok(session.reading.staleness_business_days >= 1);
    assert.ok(session.reading.staleness_business_days <= session.reading.max_age_business_days);
    assert.ok(session.sent.print_date < session.session_date, "no reading may be carried forward from its own session");
    assert.equal(session.outcome, "blocked");
    assert.equal(session.direction, "NO_CALL");
    for (const factor of session.reading.factors) assert.equal(factor.may_vote, false, `${factor.id} voted on one input`);
  }
  // One input of nine reaches three of the book's factors, and none of them may vote.
  assert.equal(record.model_coverage.engine_inputs_staged, 1);
  assert.equal(record.model_coverage.declared_inputs, CONTRACT.h1_inputs.length);
  assert.equal(record.model_coverage.factors_reading_the_input.length, 3);
  assert.equal(record.model_coverage.factors_reading_the_input.length === record.model_coverage.book_factors, false);
  // A development run is not the engine's connection and is not counted as one.
  assert.equal(PANEL.progress.engine.consumed, false);
  assert.equal(PANEL.dataset_versions.gatherer_stored.consumed_by_the_engine, false);
  assert.equal(PANEL.dataset_versions.gatherer_stored.consumed_by_the_engine_module.development_run, true);
  assert.equal(PANEL.dataset_versions.gatherer_stored.consumed_by_the_engine_module.sessions_consumed, 6);
  assert.deepEqual(PANEL.dataset_versions.gatherer_stored.consumed_by_the_engine_module.dataset_versions, [3]);
  assert.equal(PANEL.progress.engine.development_run.calls, 0);
});

test("the twelve open decisions stay visible with an owner, and the joins they depend on are checked", () => {
  assert.equal(PANEL.open_requirements.length, CONTRACT.unresolved.length);
  const contractIds = new Set(CONTRACT.unresolved.map((entry) => entry.id));
  for (const entry of PANEL.open_requirements) {
    assert.ok(entry.owner && entry.next_action.length > 10, `${entry.id} needs an owner and a next action`);
    assert.ok(Array.isArray(entry.affects_series));
  }
  for (const [series, decisions] of Object.entries(SOURCE_DECISION_BY_SERIES)) {
    assert.ok(CONTRACT.series.some((entry) => entry.id === series), `${series} is not a contract series`);
    for (const id of decisions) assert.ok(contractIds.has(id), `${id} is not a contract decision`);
  }
  for (const [series, key] of Object.entries(ACCESS_FINDING_BY_SERIES)) {
    assert.ok(GATHERER.source_access_state[key], `${key} is not a gatherer finding`);
    assert.ok(CONTRACT.series.some((entry) => entry.id === series));
  }
  assert.ok(PANEL.work_remaining.length > 0);
  for (const work of PANEL.work_remaining) assert.ok(work.owner && work.next_action);
});

test("fixtures are excluded from every count and the panel's own checks pass", () => {
  assert.equal(PANEL.fixtures.excluded_from_every_count, true);
  assert.deepEqual(PANEL.checks.failed, []);
  assert.equal(PANEL.checks.status, "PASS");
  assert.equal(PANEL.checks.results.length, 24);
  for (const result of PANEL.checks.results) {
    assert.ok(result.check && /^[a-z0-9_]+$/.test(result.check));
    assert.equal(typeof result.holds, "boolean");
    assert.ok(result.note && result.note.length > 0, `${result.check} reports no measurement`);
  }
  const names = new Set(PANEL.checks.results.map((result) => result.check));
  for (const name of [
    "approval_is_not_a_model_rule",
    "selected_model_connection_is_unclaimed",
    "selected_model_scope_is_published",
    "gatherer_packages_are_identified",
    "adapter_run_is_a_development_run",
    "adapter_gates_name_their_state",
    "engine_consumption_is_a_development_run",
    "proxy_measurement_is_not_coverage",
    "session_denominator_is_retained",
    "future_revisions_cannot_enter_earlier_sessions",
    "unchanged_current_release_is_not_missing",
    "no_invented_values_or_fallback_rule",
    "fixtures_legacy_and_adapter_stay_out_of_results",
    "progress_states_readiness_honestly",
    "results_are_scored_not_fabricated",
  ]) {
    assert.ok(names.has(name), `${name} is missing`);
  }
  assert.ok(PANEL.as_of, "the panel must say when its evidence was updated");
});

test("every H1 input the contract declares is named by a row, and factors are not counted as sources", () => {
  const named = new Set(PANEL.rows.flatMap((row) => row.required_for.h1_inputs));
  for (const input of CONTRACT.h1_inputs) assert.ok(named.has(input.key), `${input.key} is not named by any row`);
  assert.equal(PANEL.summary.required.factors, CONTRACT.factors.length);
  assert.notEqual(PANEL.summary.required.series, CONTRACT.factors.length);
  assert.equal(PANEL.rows.filter((row) => row.required_for.by_selected_model).length, 9);
  // A row can be required by both contracts, read by a factor alone (the outcome tapes), or declared with an open
  // source decision. The panel says which, rather than implying the inventory is one model's requirement list.
  for (const row of PANEL.rows) {
    assert.equal(typeof row.required_for.by_h1_candidate, "boolean");
    assert.equal(typeof row.required_for.by_the_book, "boolean");
    assert.ok(
      row.required_for.by_h1_candidate ||
        row.required_for.by_the_book ||
        row.required_for.factors.length > 0 ||
        row.approval.source_decisions.length > 0,
      `${row.id} is declared by the contract but nothing reads it`
    );
  }
});

test("the progress block answers the five questions from the rows, and is not ready", () => {
  const progress = PANEL.progress;
  assert.equal(progress.schema_version, "usd-l1-data-progress-v1");
  assert.ok(progress.model && progress.model.key === "usd_l1_25f_h1");
  assert.equal(progress.period.start, "2024-12-01");
  assert.equal(progress.period.end, "2026-11-30");
  assert.equal(progress.period.sessions, 521);
  assert.equal(progress.need.series, 9);
  assert.equal(progress.have.sessions_packaged, 6);
  assert.equal(progress.have.sessions_dataset_version, 3);
  assert.equal(progress.missing.sessions, 515);
  assert.equal(progress.engine.connected, 0);
  assert.equal(progress.engine.denominator, 9);
  assert.equal(progress.engine.consumed, false);
  assert.ok(progress.next_action && progress.next_action.owner && progress.next_action.what);
  // Six of 521 sessions is progress, never Ready.
  assert.equal(progress.ready, false);
  assert.ok(progress.ready_blockers.length > 0);
  assert.ok(progress.ready_blockers.some((line) => /6 of 521 requested sessions/.test(line)));
  // The three win rates rest on zero scored sessions and are published as null, not as 0%.
  assert.equal(progress.results.scored.combined, 0);
  assert.deepEqual(progress.results.win_rate_pct, { verified: null, unverified: null, combined: null });
  const outcomes = progress.results.outcomes;
  assert.equal(outcomes.total, 521);
  assert.equal(outcomes.no_call, 6);
  assert.equal(outcomes.unavailable, 515);
  assert.equal(outcomes.no_call + outcomes.unavailable + outcomes.directional_call, outcomes.total);
  // The legacy book is carried, labelled, and never counted into the engine answer above.
  assert.equal(progress.legacy.consumed, 11);
  assert.equal(progress.legacy.denominator, 17);
  assert.match(progress.legacy.label, /legacy book/);
  assert.notEqual(progress.legacy.consumed, progress.engine.connected);
});

test("missing evidence leaves a named blocker and never reads Ready", () => {
  const row = PANEL.rows.find((entry) => entry.id === "ice_dxy_0500_fixing");
  const proxies = readinessProblems({ selectedRows: [row], packaged: 0, requested: 521, runtimePresent: false });
  assert.ok(proxies.some((line) => /no gatherer run manifest/.test(line)));
  assert.ok(proxies.some((line) => /no measurement of the source the contract names/.test(line)));
  const absent = readinessProblems({ selectedRows: [], packaged: null, requested: 521, runtimePresent: true });
  assert.ok(absent.some((line) => /no packaged-session count/.test(line)));
  const short = readinessProblems({ selectedRows: [], packaged: 6, requested: 521, runtimePresent: true });
  assert.ok(short.some((line) => /6 of 521 requested sessions/.test(line)));
  const complete = readinessProblems({ selectedRows: [], packaged: 521, requested: 521, runtimePresent: true });
  assert.deepEqual(complete, []);
  // The panel's own block is never Ready while a blocker stands.
  assert.equal(PANEL.progress.ready, PANEL.progress.ready_blockers.length === 0);
});

