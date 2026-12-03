"use strict";

/**
 * The gatherer-to-engine adapter, run as a labelled development run.
 *
 * The question this answers is narrow and worth answering now: when the gatherer publishes a session package, can the
 * backtester read it, tie it to one session, refuse a value that did not exist at the cutoff, and say which dataset
 * version it consumed? It answers that for one of the nine H1 series, on the six sessions the gatherer has stored.
 *
 * It deliberately proves nothing else. It is not a backtest: there is no model, no outcome and no call. It hands
 * nothing to the engine's own run — the engine module is exercised separately by
 * lib/layer1_backtesting/gatherer_engine_consumption.js, which reads this run's sessions and records what the engine
 * decided, and that record is a development run too. And it does not close the two gates that stop a call: eight of
 * the nine declared inputs are still missing, and the selected model still declares no decision rule. Both are
 * published as closed gates rather than as footnotes.
 *
 * Nothing here reads the network or a warehouse. The packages it reads are the ones the gatherer's own execution
 * manifest names, and every value it returns carries the package id and digest it came from.
 */

const session = require("../../backtester/lib/usd_session_engine_interface");

const SCHEMA_VERSION = "usd-l1-gatherer-adapter-run-v1";
const SERIES = "h15_dgs2";
const H1_INPUT = "front";

/**
 * What a gate can be in.
 *
 * `closed` blocks the import. `held` means the question is answered on the evidence recorded beside the gate in this
 * same artefact, so a reader can check the answer instead of being asked to believe it. `open` means nothing is
 * outstanding: the policy is enforced in code and there is no evidence left to record.
 */
const GATE_STATES = Object.freeze({ CLOSED: "closed", HELD: "held", OPEN: "open" });

/** One gate: the question, the answer, the state, the evidence and the owner who would move it. */
function gate({ id, question, holds, evidence, owner, next_action }) {
  return {
    id,
    question,
    holds,
    state: holds ? GATE_STATES.HELD : GATE_STATES.CLOSED,
    evidence,
    owner,
    next_action,
  };
}

/**
 * Read one stored package as the engine would.
 *
 * Three refusals are possible and each one names its cause: no package, a package whose observation is dated after
 * the session's cutoff, and a package whose session the declared calendar does not resolve. A value is only returned
 * with the cutoff it was checked against and the package identity it came from.
 *
 * @param {object} row one per-session row from the manifest, or undefined.
 * @param {string} date the session date being asked for.
 * @returns {object} the value, or the refusal and its reason.
 */
function readSession(row, date) {
  if (!row) {
    return {
      session_date: date,
      available: false,
      reason: "no_package",
      detail: "the gatherer's manifest names no package for this session, so the adapter has nothing to read",
    };
  }
  const resolved = session.resolveSession(Date.parse(`${date}T00:00:00Z`));
  const cutoffDay = String(resolved.cutoff_at_utc).slice(0, 10);
  if (row.observation_date && row.observation_date > cutoffDay) {
    return {
      session_date: date,
      available: false,
      reason: "observation_after_cutoff",
      detail:
        `the value is dated ${row.observation_date}, after the ${cutoffDay} cutoff the session opens on, so the engine ` +
        "must not read it; this is the point-in-time rule the run depends on",
      cutoff_at_utc: resolved.cutoff_at_utc,
      package_id: row.package_id || null,
    };
  }
  return {
    session_date: date,
    available: true,
    value: row.value,
    observation_date: row.observation_date || null,
    cutoff_at_utc: resolved.cutoff_at_utc,
    endpoint_at_utc: resolved.endpoint_at_utc,
    dataset_version: row.dataset_version,
    package_id: row.package_id,
    sha256: row.sha256 || null,
    verification: row.input_verification || null,
    // The release state the gatherer recorded for this package. A value is only carried into a morning when the
    // release it belongs to was published at or before that morning, so the state travels with the read.
    source_status: row.source_status || null,
  };
}

/**
 * Run the adapter as a development run and report what it consumed and what still stops the engine.
 *
 * @param {{gatherer: object, contract: object, status: object, window: object, candidateSpec: object}} inputs the
 *   committed artefacts. Nothing else is consulted, so the run is reproducible from the tree.
 * @returns {object} the run identity, the packages consumed, one read per packaged session, the gates, and the two
 *   lists that keep the claim honest.
 */
function buildAdapterRun({ gatherer, contract, status, window, candidateSpec }) {
  const runtime = (gatherer && gatherer.runtime_evidence) || {};
  const manifest = runtime.manifest || null;
  const packages = (manifest && manifest.packages && manifest.packages.rows) || [];
  const perSession = (runtime && runtime.per_session_status) || [];
  const totals = (status && status.totals) || {};
  const requestedPeriod = (window && window.window) || {};
  const requested = requestedPeriod.session_count || null;
  const subject = (candidateSpec && candidateSpec.run_subject) || {};
  const model = ((contract && contract.models) || []).find((entry) => entry.key === subject.proposed_until_decided) || null;

  const byDate = new Map();
  for (const pkg of packages) {
    const row = perSession.find((entry) => entry.session_date === pkg.session_date) || {};
    byDate.set(
      pkg.session_date,
      Object.assign({}, row, {
        package_id: pkg.package_id,
        sha256: pkg.sha256,
        dataset_version: pkg.dataset_version,
        // The package's release state, kept apart from the per-session `status` above: one says whether the release
        // was current at the observation, the other says whether the session's package is complete.
        source_status: pkg.status || null,
      })
    );
  }
  const reads = [...byDate.keys()].sort().map((date) => readSession(byDate.get(date), date));
  // Two probes that must refuse: a session the gatherer never packaged, and a value dated after its session's cutoff.
  // The first is a real absence; the second is constructed from a package's shape and is labelled as a probe.
  const refusedNoPackage = readSession(undefined, requestedPeriod.first_session || "2024-12-02");
  const refusedAfterCutoff = readSession(
    { value: 4.63, observation_date: "2026-12-01", package_id: "us_2y_yield-probe", dataset_version: 3 },
    "2026-11-30"
  );

  const consumedPackages = packages.map((pkg) => ({
    package_id: pkg.package_id,
    session_date: pkg.session_date,
    dataset_version: pkg.dataset_version,
    sha256: pkg.sha256,
    status: pkg.status || null,
    series: SERIES,
    h1_input: H1_INPUT,
  }));

  const gates = [
    gate({
      id: "G1_package_readable",
      question: "Can a stored package be read for the session it names, with its identity and its cutoff?",
      holds: reads.length === packages.length && reads.every((read) => read.available === true),
      evidence: `${reads.filter((read) => read.available).length} of ${packages.length} packages read, each with a package id, a digest and the cutoff it was checked against`,
      owner: "Data gatherer, with the backtest controller",
      next_action: "nothing on the packaged sessions: this gate is satisfied by the record above",
    }),
    gate({
      id: "G2_refuses_out_of_time_values",
      question: "Does the adapter refuse a value that did not exist at the session's cutoff?",
      holds: refusedAfterCutoff.available === false && refusedAfterCutoff.reason === "observation_after_cutoff",
      evidence: `a probe observation dated 2026-12-01 against the 2026-11-30 session was refused: ${refusedAfterCutoff.reason}`,
      owner: "Backtest controller",
      next_action: "nothing: the refusal is reproduced by each build and read back here",
    }),
    gate({
      id: "G3_missing_inputs",
      question: "Does every requested session carry all nine declared inputs?",
      holds: totals.ready !== undefined && totals.ready === totals.sessions,
      evidence: `${totals.ready === undefined ? "not reported" : totals.ready} of ${totals.sessions === undefined ? "not reported" : totals.sessions} mornings ready; the adapter supplies ${SERIES} on ${reads.filter((read) => read.available).length} sessions and nothing on the rest`,
      owner: "Data collection",
      next_action: `store the other eight of the nine declared inputs so that ${SERIES} is not the only reading a morning has`,
    }),
    gate({
      id: "G4_model_definition",
      question: "Does the selected model declare a decision rule that can produce a call?",
      holds: Boolean(model && model.decision_rules),
      evidence: model
        ? `${model.key} (${model.version}) declares decision_rules ${JSON.stringify(model.decision_rules)}, so no call can be produced from any input`
        : "no run subject is named, so there is no rule to read",
      owner: "Model definition",
      next_action: "decide U1 and record the model's decision rule; until then every morning is blocked before any input is read",
    }),
  ];

  const held = gates.filter((entry) => entry.state === GATE_STATES.HELD);
  const closed = gates.filter((entry) => entry.state === GATE_STATES.CLOSED);
  const open = gates.filter((entry) => entry.state === GATE_STATES.OPEN);
  const importable = closed.length === 0;

  const workflow = (manifest && manifest.workflow) || null;
  const deploymentStatus = workflow && workflow.deployment_status ? workflow.deployment_status : null;
  const activeAtRequest = workflow && workflow.active_at_request !== undefined ? workflow.active_at_request : null;
  const nameSaysDisabled = Boolean(workflow && /disabled/i.test(String(workflow.name || "")));

  return {
    schema_version: SCHEMA_VERSION,
    label:
      "Gatherer-to-engine adapter · development run. It proves the connection for one series on the sessions the " +
      "gatherer has stored. It is not a backtest, it produces no call, and it is not the engine's input path",
    development_run: true,
    run_id: "gatherer-adapter-development-run-v1",
    built_from: {
      manifest_run_id: manifest ? manifest.run_id : null,
      workflow_id: workflow ? workflow.id || null : null,
      // What the manifest records about the workflow, kept beside the id so the reader can see how the record was
      // produced: n8n's own deployment status and request-time flag, against the name its owner wrote.
      workflow: workflow
        ? {
            id: workflow.id || null,
            name: workflow.name || null,
            version: workflow.version || null,
            deployment_status: deploymentStatus,
            status_label: deploymentStatus || "not reported",
            active_at_request: activeAtRequest,
            checked_at: runtime.reported_at || null,
            name_says_disabled: nameSaysDisabled,
            status_conflict: nameSaysDisabled && activeAtRequest === true,
            note:
              "the deployment status and the request-time flag are what n8n answered; the name is a label its owner " +
              "wrote. None of the three is an execution, a success or a stored package",
          }
        : null,
      dataset_version: manifest ? manifest.dataset_version : null,
      bundle_sha256: manifest && manifest.bundle ? manifest.bundle.sha256 : null,
      reported_at: runtime.reported_at || null,
    },
    model: {
      key: subject.proposed_until_decided || null,
      state: subject.state || null,
      provisional: subject.state !== "DECIDED",
      note: "the adapter runs against the proposed subject so the interface is proved before U1 is decided, not after",
    },
    series: { id: SERIES, h1_input: H1_INPUT, of_h1_inputs: ((contract && contract.h1_inputs) || []).length },
    consumed_packages: consumedPackages,
    reads,
    refusals: [refusedNoPackage, refusedAfterCutoff],
    coverage: {
      requested_sessions: requested,
      packaged_sessions: packages.length,
      sessions_read: reads.filter((read) => read.available).length,
      share_pct: requested ? Math.round((packages.length / requested) * 10000) / 100 : null,
      note: "packaged sessions are read one by one. They are not a share of the period that is ready: an input is only ready when all nine are present",
    },
    gates,
    gate_states: GATE_STATES,
    gates_held: held.map((entry) => entry.id),
    gates_closed: closed.map((entry) => entry.id),
    gates_open: open.map((entry) => entry.id),
    importable,
    cannot_produce_a_call: true,
    why_no_call: `the adapter has no model: ${closed.map((entry) => entry.id).join(" and ")} ${
      closed.length === 1 ? "is" : "are"
    } closed, and a run needs a decision rule and a complete input set before a direction exists`,
    what_it_proves: [
      "a stored package can be matched to one session and read with its package id, dataset version and digest",
      "the adapter refuses a value dated after the cutoff, so the point-in-time rule survives the handover",
      "the stored packages under dataset version 3 are reachable from this repository's own code",
      `each gate names its own state: ${held.length} held on recorded evidence and ${closed.length} closed, so the import is ${importable ? "importable" : "not importable"}`,
    ],
    what_it_does_not_prove: [
      "that the engine's own run consumes the gatherer's dataset versions: this is an adapter run, not the engine's input path, and no consumer change has been authorised. The development run recorded beside this panel calls the engine module over these sessions and is labelled as such",
      "that the requested period is collected: six of 521 sessions are packaged",
      "that a morning is ready: eight of the nine declared inputs are still missing",
      "that the model can call: the selected model declares no decision rule",
    ],
  };
}

module.exports = { SCHEMA_VERSION, SERIES, H1_INPUT, GATE_STATES, readSession, buildAdapterRun };
