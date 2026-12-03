"use strict";

/**
 * The Historical data sources panel.
 *
 * The panel is generated, not maintained: its rows are the contract's declared series, its required-for column is
 * the contract's own joins, its access column is the gatherer's findings, its collection column is the measured
 * session audit and its connection column is the run's own provenance. These tests pin the five distinctions that
 * make it readable — approval is not access, collected is not covered, a missing measurement is not a zero, a
 * component is not the model, and a connection needs a recorded dataset the engine actually read.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  NOT_REPORTED,
  ACCESS_FINDING_BY_SERIES,
  UNRESOLVED_BY_SERIES,
  buildDataSources,
  evidenceModeOf,
  hasRecordedReceipt,
  verificationOf,
} = require("../lib/layer1_backtesting/data_sources");
const { buildCandidateSpec } = require("../lib/layer1_backtesting/model_candidate_spec");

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
// The three artefacts the panel reads rather than re-derives: the decision sheet read against the register, the live
// gatherer manifest and the adapter's development run.
const SOURCE_DECISIONS = readJson("data/usd-layer1-inputs/source-decisions-v1.json");
const MANIFEST = readJson("data/usd-layer1-inputs/gatherer-manifest-v1.json");
const ADAPTATION = readJson("data/usd-layer1-inputs/gatherer-adapter-dev-run-v1.json");
// The record of the real engine consuming the adapter's development dataset, one decision per session.
const CONSUMPTION = readJson("data/usd-layer1-inputs/gatherer-engine-consumption-dev-run-v1.json");

const candidateSpec = buildCandidateSpec({ spec: SPEC, contract: CONTRACT, status: STATUS, window: WINDOW });
const PANEL = buildDataSources({
  contract: CONTRACT,
  window: WINDOW,
  status: STATUS,
  gatherer: GATHERER,
  engine: ENGINE,
  run: RUN,
  retrieval: RETRIEVAL,
  candidateSpec,
  sourceDecisions: SOURCE_DECISIONS,
  manifest: MANIFEST,
  adaptation: ADAPTATION,
  engineConsumption: CONSUMPTION,
});

test("the rows are the contract's declared series, one each, with the panel's seven columns", () => {
  assert.equal(PANEL.rows.length, CONTRACT.series.length);
  assert.equal(new Set(PANEL.rows.map((row) => row.id)).size, PANEL.rows.length);
  assert.deepEqual(
    PANEL.columns,
    ["Source", "Required for", "Source decision", "Access", "Collected coverage", "Engine connection", "Blocker / next action"]
  );
  for (const row of PANEL.rows) {
    assert.ok(row.label && row.provider && row.instrument, `${row.id} needs a label, a provider and an instrument`);
    assert.ok(row.expand.exact_series.includes("→"), `${row.id} needs its exact series`);
    assert.ok(row.expand.evidence.required_from.includes("contract-v1.json"), `${row.id} must say where its requirement came from`);
  }
});

test("every H1 input the contract declares is named by a row, and factors are not counted as sources", () => {
  const named = new Set(PANEL.rows.flatMap((row) => row.required_for.h1_inputs));
  for (const input of CONTRACT.h1_inputs) assert.ok(named.has(input.key), `${input.key} is not named by any row`);
  assert.equal(PANEL.summary.required.series, PANEL.rows.length);
  assert.equal(PANEL.summary.required.denominator, PANEL.rows.length);
  assert.equal(PANEL.summary.required.factors, CONTRACT.factors.length);
  assert.notEqual(PANEL.summary.required.series, CONTRACT.factors.length);
});

test("approval, access, collection, verification and connection stay separate, each with a text label", () => {
  for (const row of PANEL.rows) {
    for (const key of ["approval", "access", "collection", "verification", "engine_connection"]) {
      assert.ok(row[key] && typeof row[key].state === "string", `${row.id} has no ${key} state`);
      assert.ok(typeof row[key].label === "string" && row[key].label.length > 0, `${row.id} ${key} has no text label`);
    }
    // An access finding is never an approval.
    assert.equal(row.access.is_an_approval, false);
  }
  assert.equal(PANEL.summary.approval.approved, 0);
  assert.equal(PANEL.summary.approval.denominator, PANEL.rows.length);
  assert.match(PANEL.rows[0].approval.detail, /review_approves_sources=false/);
});

test("a source with no measurement reports 'Not yet reported' rather than zero", () => {
  const unreported = PANEL.rows.filter((row) => row.collection.state === "not_reported");
  assert.ok(unreported.length > 0, "the panel must have at least one unmeasured source");
  for (const row of unreported) {
    assert.equal(row.collection.sessions, null);
    assert.equal(row.collection.label, NOT_REPORTED);
    assert.match(row.collection.detail, /nine H1 inputs|carries no measurement/);
  }
});

test("a licensed or absent series that still reports sessions carries a substitution warning", () => {
  const flagged = PANEL.rows.filter((row) => row.contradiction);
  assert.ok(flagged.length >= 1, "the licensed ICE series is measured under its own key, so it must say so");
  for (const row of flagged) {
    assert.ok(["absent", "licensed", "refused"].includes(row.access.state));
    assert.ok(row.collection.sessions > 0);
    assert.match(row.contradiction.verdict, /never one alone/);
  }
});

test("a connection needs a dataset file the run listed and a factor read on at least one morning", () => {
  const provenance = RUN.provenance.inputs.map((entry) => entry.path);
  const connected = PANEL.rows.filter((row) => row.engine_connection.connected);
  assert.ok(connected.length > 0);
  for (const row of connected) {
    assert.equal(row.engine_connection.state, "connected");
    assert.ok(provenance.includes(row.engine_connection.dataset), `${row.id} names a dataset the run did not list`);
    assert.ok(row.engine_connection.read_mornings > 0);
    assert.ok(row.engine_connection.file_digest && row.engine_connection.file_digest.length === 64);
    assert.match(row.expand.integration_proof, /factor access ids/);
    // The evidence sentence names the file, its row count and why the run reads it — never an absent field.
    assert.match(row.engine_connection.detail, new RegExp(`${row.engine_connection.sessions} rows, \\w`), row.id);
    assert.doesNotMatch(row.engine_connection.detail, /undefined|null|NaN/, `${row.id}: the connection detail printed an absent value`);
  }
  for (const row of PANEL.rows.filter((entry) => entry.engine_connection.state === "consumed_dataset_unrecorded")) {
    assert.equal(row.engine_connection.connected, false);
  }
});

test("a historical series is verified by its publication clock, and no receipt is demanded of it", () => {
  const historical = PANEL.rows.filter((row) => row.verification.mode === "historical_reconstruction");
  assert.ok(historical.length > 0, "the macro and close series are the historical lane");
  for (const row of historical) {
    // The rule: a receipt collected afterwards cannot prove what was in hand on a past morning, so it is not required.
    assert.equal(row.verification.receipt_required, false, `${row.id}: a historical morning must not require a receipt`);
    assert.match(row.verification.basis, /publication clock/);
    if (row.expand.publication_clock) {
      const clock = row.expand.publication_clock;
      assert.ok(clock.id && clock.statement && clock.zone, `${row.id}'s clock must name itself`);
      assert.ok(typeof clock.receipt === "string" && clock.receipt.length > 0, `${row.id}'s clock must carry its receipt sentence`);
      assert.doesNotMatch(clock.receipt, /undefined/, `${row.id}: the receipt printed an absent value`);
      assert.equal(row.verification.state, "verified", `${row.id}: a recorded publication clock verifies a historical morning`);
      assert.equal(row.verification.receipt_required, false);
      assert.match(row.verification.detail, /not by a collection receipt/);
      assert.match(row.verification.label, /no receipt required/);
    } else {
      assert.equal(row.verification.state, "not_reported");
      assert.equal(row.verification.label, NOT_REPORTED);
    }
  }
});

test("a sealed-lane series is verified only by a receipt at or before the cutoff", () => {
  const sealed = PANEL.rows.filter((row) => row.verification.mode === "sealed_live_replay");
  assert.ok(sealed.length > 0, "the intraday tape series are the sealed lane");
  for (const row of sealed) {
    assert.equal(row.verification.receipt_required, true, `${row.id}: sealed live replay needs a receipt`);
    assert.match(row.verification.basis, /capture receipt/);
    assert.equal(
      row.verification.state,
      row.verification.has_receipt ? "verified" : "unverified",
      `${row.id}: the state must follow the receipt, not the clock`
    );
    if (!row.verification.has_receipt) assert.match(row.verification.detail, /not shown to have been in hand at 05:00/);
  }

  // The rule is a rule and not a description of today's data: build both outcomes from a hand-made clock.
  const tape = (receipt) => ({
    id: "synthetic_tape",
    clock: { id: "intraday_bar_at_cutoff", statement: "the bar in force at 05:00", zone: "UTC", published_lag_days: 0, receipt }
  });
  assert.equal(evidenceModeOf(tape("captured 05:00:12Z")).receipt_required, true);
  assert.equal(verificationOf(tape("capture taken at 05:00:12Z, digest sha256:…")).state, "verified");
  assert.equal(verificationOf(tape("none: a backfilled tape cannot be receipted")).state, "unverified");
  assert.equal(verificationOf(tape("none: a backfilled tape cannot be receipted")).has_receipt, false);
  // A sentence about what a collector *could* record is not a recorded capture, and is never read as one.
  const possibility = "a live collector can record a receipt; a backfilled tape cannot";
  assert.equal(hasRecordedReceipt(possibility), false);
  assert.equal(verificationOf(tape(possibility)).state, "unverified");
  assert.equal(hasRecordedReceipt("capture at 05:00:12Z, sha256:9f2c…"), true);
  assert.equal(hasRecordedReceipt("none for history"), false);
  assert.equal(hasRecordedReceipt(null), false);

  // The same absence of a receipt is not a failure in the historical lane, where the publication clock settles it.
  const macro = (receipt) => ({
    id: "synthetic_macro",
    clock: { id: "h15_same_day", statement: "released the same afternoon", zone: "America/New_York", published_lag_days: 0, receipt }
  });
  assert.equal(evidenceModeOf(macro("none")).receipt_required, false);
  const withoutReceipt = verificationOf(macro("none for history: a reconstructed publication clock is not a receipt"));
  assert.equal(withoutReceipt.state, "verified");
  assert.equal(withoutReceipt.receipt_required, false);
  assert.equal(withoutReceipt.has_receipt, false);
  assert.equal(verificationOf(macro("the release notice the publisher publishes")).state, "verified");
  // A series with no clock at all answers neither question and says so rather than borrowing a state.
  assert.equal(verificationOf({ id: "synthetic_no_clock", clock: null }).state, "not_reported");
  assert.equal(evidenceModeOf({ id: "synthetic_no_clock", clock: null }).id, "historical_reconstruction");
});

test("the DGS2 component and the complete model-input coverage keep their own denominators", () => {
  const dgs2 = PANEL.components.dgs2;
  const complete = PANEL.components.complete_model_input;
  assert.equal(dgs2.series, "h15_dgs2");
  assert.equal(dgs2.requested_sessions, 521);
  assert.equal(complete.sessions, 521);
  assert.equal(complete.ready, 0);
  assert.equal(dgs2.snapshot.sessions_with_a_package, 0, "the checkout snapshot is printed, not hidden");
  assert.equal(dgs2.runtime_reported.packages, 6, "the gatherer's runtime report is printed beside it");
  assert.match(dgs2.label, /not model-input coverage/);
});

test("the dataset versions the engine consumes are named with their digests, and none is the gatherer's", () => {
  const consumed = PANEL.dataset_versions.consumed_by_the_engine;
  assert.ok(consumed.length > 0);
  for (const entry of consumed) {
    assert.ok(entry.file && entry.digest && entry.digest.length === 64, `${entry.file} needs a digest`);
    assert.ok(entry.role, `${entry.file} needs its role`);
  }
  assert.equal(PANEL.dataset_versions.gatherer_stored.consumed_by_the_engine, false);
  assert.deepEqual(PANEL.dataset_versions.gatherer_stored.reported_dataset_versions, ["v1", "v2"]);
  assert.match(PANEL.dataset_versions.gatherer_stored.verdict, /no consumer change has been authorised/);
});

test("the twelve open decisions stay visible with an owner and the series each one affects", () => {
  assert.equal(PANEL.open_requirements.length, CONTRACT.unresolved.length);
  for (const entry of PANEL.open_requirements) {
    assert.ok(entry.owner && entry.next_action.length > 10, `${entry.id} needs an owner and a next action`);
    assert.ok(Array.isArray(entry.affects_series));
  }
  const ids = new Set(CONTRACT.unresolved.map((entry) => entry.id));
  for (const [series, decisions] of Object.entries(UNRESOLVED_BY_SERIES)) {
    assert.ok(CONTRACT.series.some((entry) => entry.id === series), `${series} is not a contract series`);
    for (const id of decisions) assert.ok(ids.has(id), `${id} is not a contract decision`);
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
  assert.equal(PANEL.checks.results.length, 15);
  for (const result of PANEL.checks.results) {
    assert.ok(result.check && /^[a-z0-9_]+$/.test(result.check));
    assert.equal(typeof result.holds, "boolean");
    assert.ok(result.note && result.note.length > 0, `${result.check} reports no measurement`);
  }
  assert.ok(PANEL.as_of, "the panel must say when its evidence was updated");
});



test("every series carries a source decision, and no series claims an approval the documents do not contain", () => {
  assert.equal(PANEL.rows.length, PANEL.source_decisions.series.length);
  for (const row of PANEL.rows) {
    const decision = row.source_decision;
    assert.equal(decision.recorded, true, `${row.id} has no source decision record`);
    assert.equal(decision.approved, false, `${row.id} claims an approval the sheet does not contain`);
    assert.ok(decision.owner && decision.next_action, `${row.id} needs an owner and a next action`);
    if (decision.family) {
      assert.ok(decision.family_title && decision.sheet_anchor, `${row.id} needs the family title and the sheet anchor`);
      assert.ok(decision.dispositions.length > 0, `${row.id} cites no requirement`);
    } else {
      assert.ok(decision.note, `${row.id} is off the sheet and must say so`);
    }
  }
  assert.equal(PANEL.summary.source_decision.approved, 0);
  assert.equal(PANEL.summary.source_decision.off_the_sheet, PANEL.source_decisions.off_the_sheet.length);
  assert.equal(PANEL.summary.source_decision.recorded, CONTRACT.series.length);
});


test("a requirement disposition disposes of the requirement, and is never read as a source approval", () => {
  const sheet = PANEL.source_decisions;
  assert.deepEqual(Object.keys(sheet.class_legend).sort(), ["FACT", "NOT ON THE SHEET", "OWNER", "PROPOSAL"]);
  assert.ok(sheet.cross_cutting_requirements.length > 0);
  for (const entry of sheet.cross_cutting_requirements) {
    assert.ok(entry.id && entry.disposition && entry.attribution, `${entry.id} needs a disposition and an attribution`);
  }
  // Every counted disposition is one of the register's own values, and none of them is called an approval.
  const known = new Set(["ACCEPTED", "CORRECTED", "OPERATIONALISED", "PRIORITISED", "OPEN"]);
  for (const [value, count] of Object.entries(sheet.disposition_counts || {})) {
    assert.ok(known.has(value), `${value} is not a requirement disposition`);
    assert.ok(count > 0);
  }
  assert.equal(sheet.counts.approved, 0, "the sheet's own count must not record an approval");
  assert.ok(sheet.approval_rule && sheet.approval_rule.length > 10);
});

test("the legacy path is what the engine reads, and a stored gatherer package is never counted as one", () => {
  const paths = PANEL.input_paths;
  assert.equal(paths.counts.denominator, CONTRACT.series.length);
  for (const row of PANEL.rows) {
    const path = row.input_path;
    assert.ok(["both", "legacy_dataset", "gatherer_package", "none"].includes(path.source), `${row.id} has no input path`);
    if (path.legacy) {
      assert.ok(path.legacy.file && path.legacy.digest, `${row.id}'s legacy file must be named with its digest`);
      assert.equal(path.legacy.consumed_by_the_engine, row.engine_connection.connected,
        `${row.id}: only the run's own record may call the legacy file consumed`);
    }
    if (path.gatherer) {
      assert.equal(path.gatherer.consumed_by_the_engine, false, `${row.id}: a gatherer package is not an engine input`);
      assert.ok(path.gatherer.session_count > 0 && path.gatherer.package_versions.length > 0);
    }
    if (path.source === "none") assert.equal(path.legacy, null, `${row.id} cannot both have and lack a legacy file`);
  }
  const dgs2 = PANEL.rows.find((row) => row.id === "h15_dgs2");
  assert.equal(dgs2.input_path.source, "both");
  assert.equal(dgs2.input_path.legacy.consumed_by_the_engine, true);
  assert.equal(dgs2.input_path.gatherer.consumed_by_the_engine, false);
  assert.equal(dgs2.gatherer_stored.dataset_version, null, "no dataset version may be invented from a package version");
});

test("the live manifest keeps an execution, a stored package and a dataset version apart", () => {
  const runtime = PANEL.gatherer_runtime;
  assert.equal(runtime.read_only, true, "the manifest is read, never written");
  assert.equal(runtime.workflow.id, MANIFEST.workflow.id);
  assert.equal(runtime.executions.returned, MANIFEST.executions.returned);
  assert.equal(runtime.stored_packages.rows, MANIFEST.stored.session_packages.rows);
  assert.deepEqual(runtime.stored_packages.dataset_versions, MANIFEST.stored.session_packages.dataset_versions);
  assert.equal(runtime.stored_packages.complete_datasets, 0, "a component package is not a dataset");
  assert.match(runtime.executions.note, /does not prove a package was stored/);
  assert.match(runtime.stored_packages.note, /component package is one input/);
  // The status is a fact about the schedule, read at a time; the name saying "disabled" is a separate flag, and
  // neither is an execution, a success or a stored package.
  assert.equal(runtime.workflow.status_label, runtime.workflow.active === true ? "Active" : "Inactive");
  assert.equal(runtime.workflow.checked_at, MANIFEST.observed_at, "a status without the time it was read is not a status");
  assert.equal(runtime.workflow.name_says_disabled, /disabled/i.test(MANIFEST.workflow.name));
  assert.match(runtime.workflow.status_note, /does not prove an execution succeeded/);
  assert.match(runtime.workflow.status_note, /does not prove a package was stored/);
  const stored = runtime.stored_packages.latest;
  assert.ok(stored && stored.session_date && stored.content_sha256.length === 64, "the latest stored package is printed in full");
  assert.equal(stored.is_complete_dataset, false);
});

test("the adapter reports every gate, and refuses a component it does not know instead of guessing", () => {
  const adapter = PANEL.adapter;
  assert.equal(adapter.adapter.development, true, "the adapter's run is a development run");
  assert.equal(adapter.adapter.read_only, true);
  assert.equal(adapter.gates.length, 5);
  for (const gate of adapter.gates) {
    assert.ok(gate.id && gate.name && gate.what && gate.next_action, `${gate.id} must say what would open it`);
    // Three states, not two: a held gate is satisfied on evidence and is not a closed one.
    assert.ok(["open", "closed", "held"].includes(gate.state), `${gate.id} has an unreadable state`);
    assert.ok(gate.owner, `${gate.id} must name an owner`);
    assert.ok(gate.evidence, `${gate.id} must record the evidence it was judged on`);
  }
  assert.equal(
    adapter.gates_open.length + adapter.gates_closed.length + adapter.gates_held.length,
    adapter.gates.length
  );
  assert.deepEqual(
    adapter.gates_held,
    ADAPTATION.gates.filter((gate) => gate.state === "held").map((gate) => gate.id),
    "a held gate is reported as held and never as blocked"
  );
  assert.equal(adapter.importable, adapter.gates_closed.length === 0, "importability is the gates, not a claim");
  assert.equal(adapter.importable, false, "three gates are closed in this run");
  assert.equal(adapter.frame.rows, ADAPTATION.frame.length);
  assert.equal(adapter.frame.rows_with_a_label, 0, "no morning is scorable while its label is pending");
  for (const input of adapter.inputs) assert.ok(input.input_key && input.series && input.units);
  assert.ok(Array.isArray(adapter.refused));
});

test("the real engine consumed the adapter's development dataset, and the coverage gap is stated", () => {
  const consumption = PANEL.engine_consumption;
  assert.ok(consumption, "the panel must carry the engine's own consumption record");
  assert.equal(consumption.engine.version, CONSUMPTION.engine.version, "the engine names its own version");
  assert.equal(consumption.engine.module, "backtester/lib/usd_layer1_backtester/engine_v1.js",
    "the record names the module the replay calls, not a stand-in");
  assert.equal(consumption.run.sessions_seen, CONSUMPTION.run.sessions_seen);
  assert.equal(consumption.run.sessions_consumed, consumption.run.sessions_eligible,
    "every session the adapter declared eligible reached the engine");
  assert.ok(consumption.run.sessions_consumed > 0, "a run that consumed nothing proves nothing");
  assert.equal(consumption.decisions.length, consumption.run.sessions_consumed);
  for (const decision of consumption.decisions) {
    assert.equal(decision.engine_version, CONSUMPTION.engine.version, `${decision.session_date}: engine version missing`);
    assert.ok(decision.reading, `${decision.session_date}: the engine's access record must show the input it read`);
    assert.equal(decision.reading.value, decision.stored_value,
      `${decision.session_date}: the engine read the stored value, not a substitute`);
    assert.equal(decision.reading.print_date, decision.stored_observation_date);
    assert.match(String(decision.package_digest), /^[0-9a-f]{64}$/, `${decision.session_date}: the package digest is carried`);
  }
  // Coverage is incomplete and says so: one input of the model's nine, no label and no score.
  assert.equal(consumption.model_coverage.incomplete, true);
  assert.equal(consumption.model_coverage.inputs_consumed, consumption.dataset.input_keys.length);
  assert.ok(consumption.model_coverage.inputs_consumed < consumption.model_coverage.inputs_declared);
  assert.match(consumption.model_coverage.label, /incomplete model coverage: \d+ of \d+ declared H1 inputs, no label and no score/);
  assert.equal(consumption.checks.ok, true, `consumption checks: ${consumption.checks.failed.join(", ")}`);
  // The panel's own check is what the page shows, and it is the same claim.
  const check = PANEL.checks.results.find((result) => result.check === "the_engine_consumed_the_adapter_dataset");
  assert.ok(check && check.holds === true, "the panel must hold the consumption check on this payload");
});

test("a payload without the consumption record does not hold the consumption check", () => {
  const without = buildDataSources({
    contract: CONTRACT,
    window: WINDOW,
    status: STATUS,
    gatherer: GATHERER,
    engine: ENGINE,
    run: RUN,
    retrieval: RETRIEVAL,
    candidateSpec,
    sourceDecisions: SOURCE_DECISIONS,
    manifest: MANIFEST,
    adaptation: ADAPTATION,
  });
  assert.equal(without.engine_consumption, null);
  const check = without.checks.results.find((result) => result.check === "the_engine_consumed_the_adapter_dataset");
  assert.equal(check.holds, false, "a missing record is not a passing check");
  assert.equal(without.checks.ok, false);
});

