"use strict";

/**
 * The gatherer-to-engine adapter.
 *
 * The panel can show what the gatherer stores and what the engine consumes, but those are two different systems
 * with two different shapes. This module is the seam between them: it takes the stored component packages that
 * scripts/request_gatherer_manifest.js wrote down and turns them into the session-keyed input frame the backtest
 * engine's consumer interface expects, or refuses to.
 *
 * The adapter is deliberately strict, because the interesting failures are silent ones. It will not invent a
 * series it does not recognise, will not carry a value for a session whose component is incomplete (X-02 forbids
 * zero-filling, interpolation and horizon substitution), will not call a component package a dataset, and will not
 * present its output as importable while the model definition is provisional or the labels are pending. What it
 * does produce is a frame a reader can inspect row by row, with every gate and every refusal named.
 */

const ADAPTER_ID = "usd-l1-gatherer-engine-adapter-v1";
const ADAPTER_VERSION = "1.0.0";

// What the engine's consumer interface accepts. Declared here so the adapter cannot drift from it silently: a
// change to this object is a change to the agreement, not an implementation detail.
const CONSUMER_INTERFACE = Object.freeze({
  id: "backtest-engine-v2-session-input-frame-v1",
  session_key: "session_date",
  row_fields: [
    "session_date",
    "session_cutoff_at_utc",
    "input_key",
    "series",
    "value",
    "units",
    "observation_date",
    "release_at",
    "source_status",
    "completeness",
    "package_id",
    "package_version",
    "content_sha256",
    "label_availability",
  ],
  missing_input_policy:
    "A session whose component is not complete is carried with usable=false and the reason. No value is zero-filled, interpolated, carried forward or swapped for another instrument or horizon.",
  model_definition_gate:
    "Mornings are importable only when the model definition names each input, its units, its lookback and its missing policy. A provisional specification closes this gate.",
  label_gate: "No morning is scorable until label_availability is AVAILABLE.",
  dataset_gate:
    "A component package is an input; a dataset is every required component for the same session. The adapter reports which of the two it received.",
});

// The only component the gatherer has stored so far, mapped onto the contract series it feeds. A component that is
// not named here is refused by name rather than passed through under a guessed identity.
const COMPONENT_MAP = Object.freeze({
  us_2y_yield: {
    series: "h15_dgs2",
    input_key: "US_2Y_YIELD",
    units: "percent",
    unit_basis: "constant-maturity par yield",
    why_in_contract: "F2, F18 and F21 read the 2-year nominal leg; the US-DE spread is derived from it",
  },
});

function text(value) {
  return value === null || value === undefined ? "" : String(value);
}

function gate(id, name, state, what, next_action) {
  return { id, name, state, what, next_action };
}

function adaptGatherer({ manifest, contract, candidateSpec, engine, run, window, observed = null }) {
  const packages = (manifest && manifest.stored && manifest.stored.session_packages) || null;
  const rows = (packages && packages.list) || [];
  const contractSeries = new Map(((contract && contract.series) || []).map((series) => [series.id, series]));

  const refused = [];
  const frame = [];
  for (const row of rows) {
    const mapping = COMPONENT_MAP[row.component_id];
    if (!mapping) {
      refused.push({
        component_id: row.component_id,
        session_date: row.session_date,
        why: "the adapter has no agreed mapping from this component to a contract series, so it is refused rather than guessed",
      });
      continue;
    }
    if (!contractSeries.has(mapping.series)) {
      refused.push({
        component_id: row.component_id,
        session_date: row.session_date,
        why: `the mapped series ${mapping.series} is not in the contract`,
      });
      continue;
    }
    const complete = row.component_complete === true && row.input_completeness === "COMPLETE";
    frame.push({
      session_date: row.session_date,
      session_cutoff_at_utc: row.session_cutoff_at_utc,
      input_key: mapping.input_key,
      series: mapping.series,
      // The value is the stored one or nothing. A missing value is null and the row says why.
      value: complete && typeof row.source_value === "number" ? row.source_value : null,
      units: mapping.units,
      unit_basis: mapping.unit_basis,
      observation_date: row.source_observation_date,
      release_at: row.session_cutoff_at_utc,
      source_status: row.source_status,
      completeness: row.input_completeness,
      package_id: row.package_id,
      package_version: row.package_version,
      content_sha256: row.content_sha256,
      label_availability: row.label_availability,
      usable: complete,
      unusable_because: complete
        ? null
        : `component completeness is ${text(row.input_completeness) || "not reported"}; no value is substituted for it`,
    });
  }

  frame.sort((a, b) => (a.session_date < b.session_date ? -1 : a.session_date > b.session_date ? 1 : 0));

  const sessions = [...new Set(frame.map((row) => row.session_date))].sort();
  const scorable = frame.filter((row) => row.label_availability === "AVAILABLE" && row.usable);
  const completeDatasets = (packages && packages.complete_datasets) || 0;
  const unfinished = frame.filter((row) => !row.usable).length;

  const modelProvisional = (() => {
    const subject = (candidateSpec && candidateSpec.run_subject) || null;
    const failing = ((candidateSpec && candidateSpec.gates) || []).filter((entry) => entry.holds === false);
    return (subject && subject.state !== "DECIDED") || failing.length > 0;
  })();
  const subjectState = (candidateSpec && candidateSpec.run_subject && candidateSpec.run_subject.state) || null;
  const failingGates = ((candidateSpec && candidateSpec.gates) || []).filter((entry) => entry.holds === false).map((entry) => entry.id);
  const gates = [
    gate(
      "G1-model-definition",
      "The model definition names each input",
      modelProvisional ? "closed" : "open",
      modelProvisional
        ? `the run subject is ${subjectState}${
            failingGates.length ? ` and ${failingGates.length} model gate(s) do not hold (${failingGates.join(", ")})` : ""
          }, so no input can be called required by the model yet`
        : "the run subject is decided and every model gate holds, so each input can be called required by the model",
      modelProvisional ? "the owner agrees the candidate specification and records which F-series the model reads" : "none"
    ),
    gate(
      "G2-missing-inputs",
      "A missing input is carried, never filled",
      "open",
      `${unfinished} of ${frame.length} row(s) are unusable and say why; no value was substituted`,
      "none - the policy is enforced in the adapter and checked on every build"
    ),
    gate(
      "G3-label",
      "No morning is scorable until its label exists",
      scorable.length ? "open" : "closed",
      `${scorable.length} of ${frame.length} row(s) have an AVAILABLE label`,
      "the label endpoint is collected after the morning closes; TGT-02 resolves what the endpoint observation is"
    ),
    gate(
      "G4-dataset",
      "A component package is not a dataset",
      completeDatasets ? "open" : "closed",
      completeDatasets
        ? `${completeDatasets} stored package(s) are marked a complete dataset`
        : `${rows.length} stored component package(s) and none marked is_complete_dataset, so the adapter hands over inputs and not a dataset`,
      "the remaining components of the selected model are collected for the same sessions"
    ),
    gate(
      "G5-fixtures",
      "Fixtures are not inputs",
      "open",
      "the engine's fixtures are excluded by construction: the adapter reads the stored package table only",
      "none"
    ),
  ];
  const closed = gates.filter((entry) => entry.state === "closed");
  const importable = closed.length === 0;

  const inputs = Object.values(
    frame.reduce((byKey, row) => {
      const entry = byKey[row.input_key] || {
        input_key: row.input_key,
        series: row.series,
        units: row.units,
        sessions: 0,
        usable_sessions: 0,
        package_versions: [],
      };
      entry.sessions += 1;
      if (row.usable) entry.usable_sessions += 1;
      if (!entry.package_versions.includes(row.package_version)) entry.package_versions.push(row.package_version);
      byKey[row.input_key] = entry;
      return byKey;
    }, {})
  );

  const modelReadsThisInput = (((candidateSpec && candidateSpec.h1_series_coverage) || {}).series || []).some(
    (entry) => (entry.series || []).includes("h15_dgs2")
  );

  return {
    schema_version: "usd-l1-gatherer-adapter-v1",
    adapter: {
      id: ADAPTER_ID,
      version: ADAPTER_VERSION,
      label: "development run",
      development: true,
      read_only: true,
      note: "This adapter reads stored packages and produces a frame for inspection. It imports nothing into the engine and starts nothing in the gatherer.",
    },
    consumer_interface: CONSUMER_INTERFACE,
    source: {
      manifest_id: (manifest && manifest.id) || null,
      observed_at: (manifest && manifest.observed_at) || observed,
      workflow_id: (manifest && manifest.workflow && manifest.workflow.id) || null,
      workflow_active: manifest && manifest.workflow ? manifest.workflow.active : null,
      assignment: (manifest && manifest.assignment) || null,
      stored_packages: rows.length,
      stored_package_versions: (packages && packages.package_versions) || [],
      stored_dataset_versions: (packages && packages.dataset_versions) || [],
    },
    scope: {
      engine_version: (engine && (engine.engine_version || (engine.engine && engine.engine.version))) || null,
      run_version: (run && run.run && run.run.run_version) || null,
      window: window
        ? { start: window.start || (window.period && window.period.start), end: window.end || (window.period && window.period.end) }
        : null,
      contract_series: contractSeries.size,
      model_provisional: modelProvisional,
      model_status: subjectState,
      model_failing_gates: failingGates,
      model_reads_this_input: modelReadsThisInput,
    },
    inputs,
    sessions: sessions.map((session) => {
      const sessionRows = frame.filter((row) => row.session_date === session);
      return {
        session_date: session,
        rows: sessionRows.length,
        usable: sessionRows.every((row) => row.usable),
        inputs: sessionRows.map((row) => row.input_key),
      };
    }),
    frame,
    refused,
    gates,
    importable,
    verdict: importable
      ? `importable: ${frame.length} row(s) across ${sessions.length} session(s), every gate open`
      : `not importable: ${closed.length} gate(s) closed (${closed.map((entry) => entry.id).join(", ")}); ` +
        `the frame is produced for inspection from ${rows.length} stored component package(s) across ${sessions.length} session(s)`,
  };
}

module.exports = { ADAPTER_ID, ADAPTER_VERSION, COMPONENT_MAP, CONSUMER_INTERFACE, adaptGatherer };
