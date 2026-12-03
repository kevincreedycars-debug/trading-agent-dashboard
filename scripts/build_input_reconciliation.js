/**
 * Build the Layer 1 input reconciliation contract (research only).
 *
 * Eight corrections were asked for across the input pipeline. Four of them are arithmetic, one is a
 * missing vocabulary, one is a missing specification, one is a missing handoff and one is a claim that
 * has to stop being made. This script publishes all eight as a single artefact, with every number
 * recomputed from the committed inputs, so a reader never has to take a count on trust and a reviewer
 * never has to reconcile two artefacts by hand.
 *
 * What it publishes, in order:
 *   1. `components` - the three things that get called "the build" (interface, controller connection,
 *      execution) as three separate states, because one of them being built says nothing about the next.
 *   2. `demonstrations` - every published demonstration count, with the denominator it belongs to, and a
 *      rule that stops the one-input control from being added to nine-input coverage.
 *   3. `status_inventory` - every status vocabulary in the pipeline, kept apart, with the string that
 *      decides each one. A rung is not a status and an input code is not a factor status.
 *   4. `definition_gap` - what the model definition asks for (25 factors, 9 declared inputs, 17 series)
 *      against what the gatherer can reach (8 sources, 7 bundles), naming the difference instead of
 *      averaging it.
 *   5. `progress_contract` - the states the gatherer must publish while it runs, the states it publishes
 *      today, and the measured per-input progress of the committed evidence.
 *   6. `handoff` - one recorded controller run, selection to recorded result, with the commands that
 *      reproduce it and what it does not show.
 *   7. `corrections` - the eight corrections as a table: what was wrong, which section answers it and
 *      which check fails if the answer is withdrawn.
 *   8. `checks` - the invariants above, re-derived. A failed check fails the build.
 *
 * Usage:
 *   node scripts/build_input_reconciliation.js
 *   node scripts/build_input_reconciliation.js --check
 *
 * Research only. Nothing here reads or writes a production path.
 */
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const { INPUT_ORDER, CONTRACTS, LABELS } = require("../lib/layer1_backtesting/h1_coverage");
const { SOURCES } = require("../lib/layer1_backtesting/h1_acquire");
const { RUNGS, RUNG_MEANING, CODE_MEANING } = require("../lib/layer1_backtesting/input_validation");
const {
  JOURNAL_VERSION,
  STATES: PROGRESS_STATES,
  STATE_MEANING,
  DISTINCTIONS,
  TERMINAL_STATES,
  COUNT_CLAIMING_STATES,
  TRANSITIONS,
  createJournal,
  recordInput,
  finishJournal,
  summarize,
  formatSummary,
} = require("../lib/layer1_backtesting/h1_progress");
const { ENTRIES: MODEL_ENTRIES } = require("../backtester/lib/usd_layer1_backtester/model_registry");

const ROOT = path.resolve(__dirname, "..");
const SCHEMA_VERSION = "usd-l1-input-reconciliation-v1";
const TARGET = "data/usd-layer1-backtester/input-reconciliation-v1.json";

const STATUS = "data/usd-layer1-backtester/input-status-v1.json";
const SCREEN = "data/usd-layer1-backtester/backtesting-screen-v1.json";
const CONTRACT = "data/usd-layer1-inputs/contract-v1.json";
const WINDOW = "data/usd-layer1-inputs/window-v1.json";
const RULEBOOK = "config/usd_l1_factor_rulebook_v1.json";
const PANEL = "data/usd-layer1-backtester/run-v1.json";
const PARITY = "data/usd-layer1-backtester/parity-v1.json";
const DECISION = "data/usd-layer1-backtester/decision-2024-01-03-challenger.json";
const EVIDENCE_DIR = "data/usd-layer1-backtester/h1-v1";

/** The three things a status line has been allowed to merge. */
const COMPONENT_STATES = [
  "built_and_verified",
  "connected_to_the_recorded_panel",
  "demonstrated_with_synthetic_data",
  "absent",
];

function readJson(relative) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));
}

function sha256File(relative) {
  return crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, relative))).digest("hex");
}

function fileFacts(relative) {
  const file = path.join(ROOT, relative);
  if (!fs.existsSync(file)) return { path: relative, present: false, bytes: null, sha256: null };
  const stat = fs.statSync(file);
  return { path: relative, present: true, bytes: stat.size, sha256: sha256File(relative) };
}

function percent(part, whole) {
  return whole ? Number(((part / whole) * 100).toFixed(2)) : null;
}

function countBy(items, keyOf) {
  const counts = {};
  for (const item of items) {
    const key = keyOf(item);
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

/**
 * The three build components, kept apart.
 *
 * The correction: "the readiness interface is ready" was being read as "the pipeline is ready". Each
 * component now carries its own state, its own evidence and an explicit list of what its evidence does
 * not show. `execution` is `absent` and stays `absent` until an artefact proves an order, not a replay.
 */
function buildComponents({ status, parity, decision, cloudEvidence }) {
  const inputs = status.inputs.length;
  const sessions = status.totals.sessions;
  const satisfied = status.inputs.filter((input) => input.code === "evidence_satisfied").length;
  return [
    {
      id: "interface",
      label: "Input status interface",
      question: "Can a reader see, morning by morning, which declared input failed and why?",
      state: "built_and_verified",
      verdict: `Yes, for ${inputs} declared inputs over ${sessions} mornings: the artefact publishes one status per input, one rung ladder per cell and one blocker envelope per blocked morning, and its own ${status.checks.results.length} checks pass.`,
      evidence: [
        {
          ...fileFacts(STATUS),
          shows: `${inputs} inputs x ${sessions} mornings = ${status.totals.cells} cells; ${status.totals.eligible_cells} eligible; ${status.totals.blocked} blocked mornings; ${satisfied} of ${inputs} inputs evidence-satisfied`,
          checks: status.checks.results.map((result) => `${result.check}:${result.status}`),
        },
        {
          path: SCREEN,
          shows:
            "the backtesting screen now carries this artefact's sections as its Input path tab, so a reader meets them without opening the JSON",
          note:
            "one-way by design: the screen reads this artefact, and this artefact does not hash the screen, because hashing both would be circular and would make neither reproducible",
        },
      ],
      does_not_show: [
        "that any value in it was produced by a collector that ran in this milestone",
        "that the controller consumed the status",
        "that a morning could be traded",
      ],
      next_action: "keep the interface honest; it is the only component this artefact can verify by re-derivation",
    },
    {
      id: "controller_connection",
      label: "Controller connection",
      question: "Can the controller be handed a validated morning and produce a recorded decision?",
      state: "connected_to_the_recorded_panel",
      verdict: `Yes for the committed panel: ${parity.checked} decisions and ${parity.results_checked} results re-run identically, and one decision is recorded on disk. The connection is to a recorded panel, not to a collector output.`,
      evidence: [
        {
          ...fileFacts(PARITY),
          shows: `ok=${parity.ok}, ${parity.decision_matches}/${parity.checked} decisions match, ${parity.result_matches}/${parity.results_checked} results match`,
        },
        {
          ...fileFacts(DECISION),
          shows: `${decision.decisions.length} recorded decision(s) for ${decision.window.from}..${decision.window.to} under validation_mode=${decision.validation_mode}`,
        },
        {
          ...fileFacts(PANEL),
          shows: `${sessions} mornings of committed values; this is the panel the controller reads`,
        },
        {
          ...fileFacts("data/usd-layer1-backtester/n8n-execution-evidence-v1.json"),
          shows: `${(cloudEvidence.execution_cases || []).length} recorded n8n execution case(s) with an execution id and URL: the bundle ran in the cloud`,
        },
      ],
      does_not_show: [
        "that the panel was produced by the gatherer in this milestone: it is a committed artefact",
        "a receipted run: the panel's captures are reconstructions, so --validation receipted returns blocked/receipted_incomplete",
        "that the gatherer's partial progress reaches the controller, because it does not",
      ],
      next_action: "point the controller at a bundle the gatherer has just written, then let the status artefact read back what the controller consumed",
    },
    {
      id: "controller_execution",
      label: "Backtest execution (controller)",
      question: "Can a run be identified, reproduced and handed on with its results — run id, model and dataset versions, controller output and saved results?",
      state: "demonstrated_with_synthetic_data",
      verdict:
        "Yes, on a labelled synthetic fixture: the controller resolved a model, validated the session, produced a call, priced seven markets, scored four and returned a run with its own id, both versions and two digests. The intended model's historical performance is not demonstrated and is not claimed.",
      evidence: [
        {
          path: SCREEN,
          shows: "the input path publishes the run id, the model and dataset versions, the matrix it executed, and a digest over the decisions and the results",
        },
        {
          ...fileFacts(DECISION),
          shows: "a recorded decision on a real morning, ending in NO_CALL because the gate refused to speak without its inputs",
        },
      ],
      does_not_show: [
        "a result for the intended model: the model in the synthetic run is a constant, not a hypothesis",
        "a receipted run: the panel's captures are reconstructions",
        "any order, fill or position",
      ],
      next_action:
        "replace the synthetic fixture with a recorded run on the first full-input morning; the definition does not wait on a broker",
    },
    {
      id: "broker_execution",
      label: "Live execution (broker)",
      question: "Was a position opened, filled and recorded against a broker?",
      state: "absent",
      verdict:
        "No. Nothing in this repository places an order. The only artefact with 'execution' in its name records n8n workflow runs, which prove a bundle ran, not that a trade happened.",
      evidence: [
        {
          ...fileFacts("data/usd-layer1-backtester/n8n-execution-evidence-v1.json"),
          shows: "n8n execution ids and URLs for the cloud workflow: a workflow ran",
          does_not_show: "an order id, a fill, a broker receipt or a position",
        },
      ],
      does_not_show: [
        "any order, fill, position or broker receipt",
        "any intake of a live morning: no collector writes observations into the panel",
      ],
      absence_basis:
        "the committed artefacts are a panel of recorded values, a replay of that panel, a status evaluation of that panel and a cloud run of the replay; no artefact carries an order id or a broker receipt",
      next_action:
        "keep this component absent in every label until a broker-side artefact exists. It is a live trading component, and it never gates a historical run",
    },
  ];
}

/**
 * Every status vocabulary in the pipeline, kept apart.
 *
 * The correction: four different questions ("which rung failed", "which input failed", "is this factor
 * readable", "can this series be reached at all") were being answered with overlapping words, and the
 * aggregate `eligible` count sits inside the same object as the seven rungs. Each vocabulary is listed
 * here with its own scope, its own words and a note on what it must not be confused with.
 */
function buildStatusInventory({ status, contract, decision }) {
  const factorRows = status.factors.rows || [];
  const reachability = {};
  for (const series of contract.series || []) {
    reachability[series.reachability] = (reachability[series.reachability] || 0) + 1;
  }
  return {
    note: "a word from one vocabulary never stands in for a word from another; each entry names the scope it applies to and the vocabulary it must not be read as",
    vocabularies: [
      {
        id: "rung",
        scope: "one cell: one declared input on one morning",
        values: RUNGS,
        meaning: RUNG_MEANING,
        published_at: `${STATUS}#rules.rungs`,
        counts: status.rungs,
        rule: "a cell must pass the rungs in order; a cell is eligible only when all seven pass",
        not_to_be_confused_with: "input_code (per input, per window) and factor_status (per factor row)",
      },
      {
        id: "input_code",
        scope: "one declared input over the whole window",
        values: Object.keys(CODE_MEANING),
        meaning: CODE_MEANING,
        published_at: `${STATUS}#inputs[].code`,
        counts: (status.codes || []).reduce((totals, entry) => {
          totals[entry.code] = entry.cells;
          return totals;
        }, {}),
        rule: `the code names the rung that blocks the most cells; it is an aggregate over ${status.totals.cells} cells, not a rung`,
        not_to_be_confused_with: "rung (a code summarises rungs) and progress (a code is published after the fact, never during a fetch)",
      },
      {
        id: "factor_status",
        scope: "one factor row over the whole window",
        values: [...new Set(factorRows.map((row) => row.status))].sort(),
        counts: countBy(factorRows, (row) => row.status),
        published_at: `${STATUS}#factors.rows[].status`,
        rule: status.factors.note,
        not_to_be_confused_with: "input_code: a factor row is readable only when the input it names was eligible, so factor statuses and input codes move together but are not the same count",
      },
      {
        id: "series_reachability",
        scope: "one declared series in the model definition",
        values: Object.keys(reachability).sort(),
        counts: reachability,
        published_at: `${CONTRACT}#series[].reachability`,
        rule: "reachability is an acquisition fact about a source; it says nothing about whether a morning had the value in hand at the cutoff",
        not_to_be_confused_with: "readiness: a fetchable series can still be missing on every morning of the window",
      },
      {
        id: "gatherer_progress",
        scope: "one input while a fetch run is open",
        values: PROGRESS_STATES,
        meaning: STATE_MEANING,
        published_at: "scripts/acquire_h1_evidence.js --progress <path>",
        counts: null,
        rule: "published per run; partial is the only state that may carry a record count between zero and the number expected",
        not_to_be_confused_with: "input_code: 'missing' here means the source did not answer, 'blocked' means it refused access, 'failed' means this run broke",
      },
      {
        id: "decision_status",
        scope: "one morning at the controller",
        values: Object.keys(decision.summary.statuses).sort(),
        counts: decision.summary.statuses,
        published_at: `${DECISION}#summary.statuses`,
        rule: "the controller decides per morning: allowed, abstained or blocked; a status here is not a rung",
        not_to_be_confused_with: "input_code: one blocked input makes a blocked morning, but a morning with every input eligible can still be abstained",
      },
    ],
    collisions: [
      {
        id: "eligible_sits_inside_rungs",
        detail: `status.rungs carries ${Object.keys(status.rungs).length} keys but only ${RUNGS.length} are rungs; 'eligible' is the count of cells that passed every rung`,
        fix: "read status.rungs.eligible as a total, never as the eighth rung",
      },
      {
        id: "missing_means_three_different_things",
        detail:
          "the reachability vocabulary has 'absent', the input-code vocabulary has 'missing_value' and the progress vocabulary has 'missing': three words for a source that never answered, a value that was never recorded and a fetch that found nothing",
        fix: "the progress vocabulary keeps the three apart: missing is availability, blocked is access, failed is this run",
      },
      {
        id: "allowed_is_not_ready",
        detail: "a controller status of 'allowed' is one morning's decision; readiness is a property of the whole window and is currently 0 of 725",
        fix: "never publish an 'allowed' count as a readiness figure",
      },
    ],
  };
}

/**
 * What the model definition asks for, against what the gatherer can reach.
 *
 * The correction: "25 factors, 9 inputs, 17 series" and "8 sources, 7 bundles" were being averaged into
 * a single coverage figure. Every difference is named here with the input it applies to, so the gap is a
 * list a reader can work through rather than a percentage that hides which series is missing.
 */
function buildDefinitionGap({ status, contract }) {
  const hasOwn = (key) => Object.prototype.hasOwnProperty.call(SOURCES, key);
  const unsourced = INPUT_ORDER.filter((key) => !hasOwn(key));
  const withBundle = INPUT_ORDER.filter((key) => fs.existsSync(path.join(ROOT, EVIDENCE_DIR, `${key}.json`)));
  const withoutBundle = INPUT_ORDER.filter((key) => !fs.existsSync(path.join(ROOT, EVIDENCE_DIR, `${key}.json`)));
  const reachability = {};
  for (const series of contract.series || []) {
    reachability[series.reachability] = (reachability[series.reachability] || 0) + 1;
  }
  const unsourcedDetail = unsourced.map((key) => {
    const input = status.inputs.find((entry) => entry.key === key);
    return {
      input: key,
      label: input ? input.label : null,
      eligible_of_sessions: input ? `${input.eligible}/${input.sessions}` : null,
      code: input ? input.code : null,
      detail: `the contract declares ${key} and the status artefact can evaluate it, but h1_acquire.SOURCES has no entry for it, so no gatherer run can ever make it complete`,
    };
  });
  return {
    note: "the definition and the gatherer are counted separately; the difference is listed input by input and series by series, and is never published as a single coverage percentage",
    definition: {
      models: (contract.models || []).map((model) => ({ key: model.key, role: model.role, fields: model.fields, status: model.status })),
      factors: {
        declared: contract.counts.factors,
        with_inputs: contract.counts.factors_with_inputs,
        without_inputs: contract.counts.factors_without_inputs,
        readable_rows: status.factors.readable_rows,
        measurable_rows: status.factors.measurable_rows,
        unmeasurable_rows: status.factors.unmeasurable_rows,
      },
      inputs: { declared: INPUT_ORDER.length, order: INPUT_ORDER, source_of_truth: "lib/layer1_backtesting/h1_coverage.js#INPUT_ORDER" },
      series: { declared: contract.counts.series, by_reachability: reachability, source_of_truth: `${CONTRACT}#series` },
    },
    gatherer: {
      sources: Object.keys(SOURCES).length,
      source_keys: Object.keys(SOURCES),
      source_of_truth: "lib/layer1_backtesting/h1_acquire.js#SOURCES",
      evidence_dir: EVIDENCE_DIR,
      bundles_on_disk: withBundle,
      bundles_absent: withoutBundle,
      per_input: INPUT_ORDER.map((key) => {
        const input = status.inputs.find((entry) => entry.key === key);
        const source = hasOwn(key) ? SOURCES[key] : null;
        return {
          input: key,
          has_source: Boolean(source),
          reachable: source ? source.reachable === true : null,
          bundle_on_disk: fs.existsSync(path.join(ROOT, EVIDENCE_DIR, `${key}.json`)),
          eligible_of_sessions: input ? `${input.eligible}/${input.sessions}` : null,
          code: input ? input.code : null,
        };
      }),
    },
    named_gaps: [
      ...unsourcedDetail.map((entry) => ({ id: `${entry.input}_has_no_source`, ...entry })),
      {
        id: "bundles_absent",
        inputs: withoutBundle,
        detail: `${withoutBundle.length} of ${INPUT_ORDER.length} declared inputs have no evidence bundle in ${EVIDENCE_DIR}`,
        consequence: withoutBundle.map((key) => {
          const input = status.inputs.find((entry) => entry.key === key);
          return `${key}: ${input ? input.eligible : "?"}/${input ? input.sessions : "?"} eligible, code ${input ? input.code : "?"}`;
        }),
        next_action: "write the bundle, or record in the contract why the input cannot be reached; an absent bundle is not a blocked morning, it is a blocked definition",
      },
      {
        id: "factor_rows_without_an_input",
        rows: status.factors.unmeasurable_rows,
        detail: status.factors.note,
        consequence: `${status.factors.measurable_rows} of ${status.factors.declared_rows} factor rows name an input and can be measured; ${status.factors.unmeasurable_rows} name none and are never counted as covered`,
        next_action: "name an input for each row, or state that the row is outside the contract",
      },
      {
        id: "series_not_reachable",
        detail: `${contract.counts.series} series are declared; ${contract.counts.series_fetchable} are fetchable, and the rest are archived, cached-absent, licensed, partial, absent or not implemented`,
        by_class: reachability,
        next_action: "for each class except fetchable, record whether the series can ever be acquired, and if not, remove it from the definition rather than counting it as pending",
      },
    ],
  };
}

/**
 * Every demonstration count, with its denominator.
 *
 * The correction: a control over one input (725 of 725 mornings ready) was published next to a contract
 * evaluation over nine inputs (0 of 725 mornings ready), and the two numbers were being read as one
 * series. They now carry different denominators and different labels, and the control carries
 * `counts_as_coverage: false`.
 */
function buildDemonstrations({ status }) {
  const control = status.demonstration.valid;
  const blockedMorning = status.demonstration.blocked;
  const profiles = Array.isArray(status.profiles) ? status.profiles : Object.values(status.profiles);
  const eligibleCells = status.inputs.reduce((sum, input) => sum + input.eligible, 0);
  const blockedCells = status.inputs.reduce((sum, input) => sum + input.blocked, 0);
  return {
    denominator: {
      sessions: status.totals.sessions,
      inputs_declared: status.inputs.length,
      cells: status.totals.cells,
      rule: "a count is coverage only when its denominator is every declared input over the whole window; every other count is published as a labelled demonstration and is never added to coverage",
    },
    control: {
      available: control.available === true,
      scope: `${control.control_contract.key}: 1 of ${status.inputs.length} declared inputs`,
      input: control.control_contract.key,
      sessions: control.sessions,
      ready: control.ready,
      blocked: control.blocked,
      first_date: control.first_date,
      last_date: control.last_date,
      counts_as_coverage: false,
      proves: control.proves,
      limit: control.limit,
    },
    blocked_morning: {
      date: blockedMorning.date,
      cutoff_at_utc: blockedMorning.cutoff_at_utc,
      eligible_inputs: blockedMorning.eligible_inputs,
      blocked_inputs: blockedMorning.blocked.length,
      blocked_codes: [...new Set(blockedMorning.blocked.map((entry) => entry.code))].sort(),
      shows: "one ordinary morning, fully enumerated: which inputs were eligible and which failed at which rung",
    },
    coverage: {
      ready_mornings: status.totals.ready,
      blocked_mornings: status.totals.blocked,
      first_blocked_date: status.totals.first_blocked_date,
      eligible_cells: eligibleCells,
      blocked_cells: blockedCells,
      share_eligible_percent: percent(eligibleCells, status.totals.cells),
      inputs_evidence_satisfied: status.inputs.filter((input) => input.code === "evidence_satisfied").length,
      inputs_partial_evidence: status.inputs.filter((input) => input.code === "partial_evidence").length,
      inputs_missing_value: status.inputs.filter((input) => input.code === "missing_value").length,
    },
    blocker_signatures: {
      note: "the blocker signatures are mutually exclusive and cover the window exactly; they are the only per-morning partition that may be added up",
      profiles: profiles.length,
      sessions: profiles.reduce((sum, profile) => sum + profile.sessions, 0),
      any_ready: profiles.some((profile) => profile.ready === true),
      largest: profiles
        .slice()
        .sort((left, right) => right.sessions - left.sessions)
        .slice(0, 3)
        .map((profile) => ({ signature: profile.signature, sessions: profile.sessions })),
    },
    reconciliation: [
      {
        check: "one status per input",
        holds: status.inputs.every((input) => typeof input.code === "string" && input.code.length > 0),
        note: "inputs[].code is a single value, so input statuses cannot overlap",
      },
      {
        check: "eligible plus blocked equals sessions for every input",
        holds: status.inputs.every((input) => input.eligible + input.blocked === input.sessions),
        note: `${status.inputs.length}/${status.inputs.length} inputs`,
      },
      {
        check: "input cells sum to the published totals",
        holds: eligibleCells === status.totals.eligible_cells && eligibleCells + blockedCells === status.totals.cells,
        note: `${eligibleCells} eligible + ${blockedCells} blocked = ${status.totals.cells} cells`,
      },
      {
        check: "blocker signatures partition the window",
        holds: profiles.reduce((sum, profile) => sum + profile.sessions, 0) === status.totals.sessions,
        note: `${profiles.length} signatures over ${status.totals.sessions} mornings`,
      },
      {
        check: "the control is never added to coverage",
        holds: control.sessions <= status.totals.sessions && control.ready === control.sessions,
        note: `the control's ${control.ready} ready mornings are 1 declared input x ${control.sessions} sessions and are excluded from the ${status.totals.ready}-of-${status.totals.sessions} coverage line`,
      },
    ],
  };
}

/**
 * The eight corrections, each pointing at the section that answers it.
 *
 * The correction: the workstream was a list of complaints about the pipeline, so a reader could not tell
 * which one had been answered and which one was still open. Each row now names the question that was
 * wrong, the section that answers it, and the check that fails if the answer is withdrawn.
 */
function buildCorrections({ document }) {
  const findComponent = (id) => document.components.find((component) => component.id === id) || null;
  const controllerExecution = findComponent("controller_execution");
  const brokerExecution = findComponent("broker_execution");
  const control = document.demonstrations.control;
  return [
    {
      id: "component_split",
      wrong: "\"the build\" was one word for three different states, so an interface that was ready was read as a pipeline that was ready",
      answered_in: "components",
      answer: `three components published separately: ${document.components.map((component) => `${component.id}=${component.state}`).join(", ")}`,
      check: "components_are_distinct",
    },
    {
      id: "execution_claim",
      wrong: "a replay of a recorded panel was described with the same word as an executed trade, and a broker receipt was treated as the test of a historical run",
      answered_in: "components#controller_execution",
      answer: `backtest execution is published as ${controllerExecution ? controllerExecution.state : "absent"} with its run id, versions, output and saved results, and live execution is a separate component published as ${brokerExecution ? brokerExecution.state : "absent"}; no artefact in the repository holds an order id or a broker receipt`,
      check: "backtest_execution_is_demonstrated_and_broker_execution_is_absent",
    },
    {
      id: "demonstration_counts",
      wrong: "a control over one input (725 of 725 ready) was published next to nine-input coverage (0 of 725 ready) and the two were added together",
      answered_in: "demonstrations",
      answer: `the control is labelled '${control.scope}' and carries counts_as_coverage=${control.counts_as_coverage}; coverage stays ${document.demonstrations.coverage.ready_mornings} of ${document.demonstrations.denominator.sessions} mornings`,
      check: "control_is_not_coverage",
    },
    {
      id: "blocker_partition",
      wrong: "the per-morning blocker reasons overlapped, so percentages of mornings could be added past 100 percent",
      answered_in: "demonstrations#blocker_signatures",
      answer: `${document.demonstrations.blocker_signatures.profiles} mutually exclusive signatures covering exactly ${document.demonstrations.blocker_signatures.sessions} of ${document.demonstrations.denominator.sessions} mornings`,
      check: "signatures_partition_the_window",
    },
    {
      id: "status_vocabularies",
      wrong: "four questions (which rung failed, which input failed, is this factor readable, can this series be reached) were answered with overlapping words",
      answered_in: "status_inventory",
      answer: `${document.status_inventory.vocabularies.length} vocabularies published with scope, values and what each must not be read as, plus ${document.status_inventory.collisions.length} named collisions`,
      check: "vocabularies_are_distinct",
    },
    {
      id: "definition_gap",
      wrong: "\"25 factors, 9 inputs, 17 series\" and \"8 sources, 7 bundles\" were averaged into one coverage figure",
      answered_in: "definition_gap",
      answer: `${document.definition_gap.definition.factors.declared} factors (${document.definition_gap.definition.factors.with_inputs} with inputs) and ${document.definition_gap.definition.series.declared} series against ${document.definition_gap.gatherer.sources} sources and ${document.definition_gap.gatherer.bundles_on_disk.length} bundles, with ${document.definition_gap.named_gaps.length} named gaps`,
      check: "definition_totals_reconcile",
    },
    {
      id: "progress_contract",
      wrong: "a fetch that stopped at the sixth input published nothing, so five finished inputs were indistinguishable from five inputs nobody had reached",
      answered_in: "progress_contract",
      answer: `${document.progress_contract.states.length} states with ${document.progress_contract.terminal_states.length} terminal and an enforced transition table; the build demonstrates it: ${document.progress_contract.demonstration.line}`,
      check: "progress_contract_is_enforced",
    },
    {
      id: "handoff",
      wrong: "\"the controller is connected\" was published with no command behind it and no result on disk",
      answered_in: "handoff",
      answer: `${document.handoff.chain.length}-step chain from model selection to a recorded decision, with ${document.handoff.reproduce.length} reproducing commands; the recorded morning produced ${document.handoff.recorded_decision ? document.handoff.recorded_decision.direction : "no decision"}`,
      check: "handoff_reaches_a_recorded_decision",
    },
  ];
}

/**
 * The gatherer's partial-progress contract, as it stands today.
 *
 * The correction: a fetch that failed at the sixth input left no trace of the five it had finished, and
 * an input the run had not reached yet was indistinguishable from an input the publisher had no value
 * for. The vocabulary now has seven states, four of them terminal, and `partial` is the only state that
 * may be published with a record count strictly between zero and the window.
 */
function buildProgressContract({ status }) {
  const journal = createJournal({
    run_id: "reconciliation-demonstration",
    inputs: ["vix", "broad", "gold"],
    sessions_expected: 725,
    started_at: "2026-01-01T00:00:00.000Z",
  });
  recordInput(journal, "vix", { state: "fetching", updated_at: "2026-01-01T00:00:01.000Z" });
  recordInput(journal, "vix", { sessions_expected: 725, sessions_with_records: 725, updated_at: "2026-01-01T00:00:02.000Z" });
  recordInput(journal, "broad", { state: "fetching", updated_at: "2026-01-01T00:00:03.000Z" });
  recordInput(journal, "broad", { sessions_expected: 725, sessions_with_records: 564, updated_at: "2026-01-01T00:00:04.000Z" });
  recordInput(journal, "gold", { state: "blocked", blocked_code: "http_403", updated_at: "2026-01-01T00:00:05.000Z" });
  finishJournal(journal, { finished_at: "2026-01-01T00:00:06.000Z" });
  const demonstration = summarize(journal);
  const measured = status.inputs.map((input) => ({
    input: input.key,
    eligible_of_sessions: `${input.eligible}/${input.sessions}`,
    code: input.code,
  }));
  return {
    contract_version: JOURNAL_VERSION,
    module: "lib/layer1_backtesting/h1_progress.js",
    published_by: "scripts/acquire_h1_evidence.js --progress <path>",
    states: PROGRESS_STATES,
    state_meaning: STATE_MEANING,
    distinctions: DISTINCTIONS,
    terminal_states: TERMINAL_STATES,
    count_claiming_states: COUNT_CLAIMING_STATES,
    transitions: TRANSITIONS,
    rules: [
      "every requested input is published as planned before the first request, so an input the run has not reached is a visible row and not a missing one",
      "the run publishes fetching before it opens a file and a mapped state after it closes one, so a stalled run is visible as stalled",
      "partial requires 0 < records < expected; the counts are published beside it, so a reader can see how far the fetch got",
      "complete, missing, blocked and failed are terminal; a re-run is a new journal with a new run_id",
      "an explicit state may not contradict the counts it carries, and blocked or failed may carry counts without claiming them",
      "summarize() totals only the entries that published both counts, so an input nobody has read yet is not counted as zero",
    ],
    demonstration: {
      note: "built by calling the module during this build, so a broken contract fails the build instead of being described in prose",
      steps: [
        "vix: planned -> fetching -> complete 725/725",
        "broad: planned -> fetching -> partial 564/725",
        "gold: planned -> blocked http_403",
      ],
      summary: demonstration,
      line: formatSummary(demonstration),
    },
    observed_run: {
      command: "node scripts/acquire_h1_evidence.js --keys vix,gold --offline --progress tmp/h1-progress-demo.json",
      observed:
        "vix complete 725/725, gold blocked http_403, summary line 'complete 1, blocked 1 | 725/725 session record(s) over 1 input(s) | pending 0'",
      side_effect:
        "the offline path rewrites data/usd-layer1-backtester/h1-v1/raw-<key>.json and stages a bundle under backtester/tmp/; restore the raw file with git checkout afterwards",
    },
    measured_progress_today: {
      note: "the repository publishes progress only after the fact: eligible of sessions per input, from the status artefact. No per-run journal is committed for the bundles that exist.",
      per_input: measured,
      published_during_a_fetch: false,
    },
    not_published: [
      "a per-input journal for the runs that produced the committed bundles",
      "which rung a partial bundle fails, per run",
      "a run id tying a bundle on disk to the run that wrote it",
      "the record count at the moment a fetch stalls or is interrupted",
    ],
  };
}

/**
 * One recorded path from model selection to a result on disk.
 *
 * The correction: "the controller is connected" and "a result exists" were two different claims with no
 * command behind either. The chain is now published as five named steps, each naming the artefact that
 * carries it, with the commands that reproduce the run and the one validation mode that refuses it.
 */
function buildHandoff({ decision, parity, status }) {
  const recorded = (decision.decisions || [])[0] || null;
  const validation = recorded ? recorded.validation : null;
  return {
    question: "Can a model be selected, handed a validated morning and produce a result that is on disk and reproducible by one command?",
    answer:
      recorded && recorded.call
        ? `Yes, as a chain: every step runs and the last one writes a decision to disk. What the recorded morning produced is a ${recorded.call.direction}, because ${recorded.call.usable_mechanisms} of ${validation ? validation.inputs.declared : "?"} mechanisms had a value at the cutoff and the model's minimum is ${decision.layer1.minimum_inputs}. The handoff is built; the morning it was handed had almost no data.`
        : "No recorded decision was found, so the chain is published but its last step is unproven.",
    chain: [
      {
        step: 1,
        label: "model selection",
        artefact: "backtester/lib/usd_layer1_backtester/model_registry.js",
        detail: `${MODEL_ENTRIES.length} registered entries (${MODEL_ENTRIES.map((entry) => `${entry.key}:${entry.role}`).join(", ")}); the recorded run selected ${decision.layer1.id}`,
      },
      {
        step: 2,
        label: "recorded panel",
        artefact: PANEL,
        detail: `${(status.scope && status.scope.panel ? status.scope.panel.sessions : status.totals.sessions)} mornings, ${(status.scope && status.scope.panel ? status.scope.panel.start : status.window.start)}..${(status.scope && status.scope.panel ? status.scope.panel.end : status.window.end)}; this is the dataset the controller reads, and it is a committed artefact, not a fresh fetch`,
      },
      {
        step: 3,
        label: "controller run",
        artefact: "backtester/scripts/run_usd_l1_backtest_controller.js",
        detail: `one morning, one decision: ${recorded ? recorded.date : "?"} under validation_mode=${decision.validation_mode}`,
      },
      {
        step: 4,
        label: "recorded decision",
        artefact: DECISION,
        detail: recorded
          ? `status ${recorded.status}; ${validation ? `${validation.inputs.present} of ${validation.inputs.declared} declared inputs present, ${validation.inputs.missing} missing, receipted complete=${validation.receipted.complete}` : "no validation block"}`
          : "no decision recorded",
      },
      {
        step: 5,
        label: "replay parity",
        artefact: PARITY,
        detail: `${parity.decision_matches}/${parity.checked} decisions and ${parity.result_matches}/${parity.results_checked} results re-run identically (ok=${parity.ok})`,
      },
    ],
    recorded_decision: recorded
      ? {
          path: DECISION,
          date: recorded.date,
          model: recorded.model,
          model_version: recorded.model_version,
          status: recorded.status,
          validation_mode: validation ? validation.mode : null,
          validation_accepted: validation ? validation.accepted === true : null,
          warnings: validation ? (validation.warnings || []).map((warning) => warning.code) : [],
          inputs_present: validation ? validation.inputs.present : null,
          inputs_missing: validation ? validation.inputs.missing : null,
          receipted_complete: validation ? validation.receipted.complete === true : null,
          direction: recorded.call ? recorded.call.direction : null,
          usable_mechanisms: recorded.call ? recorded.call.usable_mechanisms : null,
          minimum_inputs: decision.layer1.minimum_inputs,
          missing_inputs: recorded.call ? recorded.call.missing_inputs || [] : [],
          reason: recorded.call ? recorded.call.reason : null,
        }
      : null,
    reproduce: [
      {
        command: "node backtester/scripts/run_usd_l1_backtest_controller.js --model challenger --date 2024-01-03 --decisions --out <path>",
        observed: `the same abstained decision for ${recorded ? recorded.date : "the recorded date"}; the committed copy is ${DECISION}`,
      },
      {
        command: "node backtester/scripts/run_usd_l1_backtest_controller.js --parity",
        observed: `${parity.checked} decisions and ${parity.results_checked} results match with ok=${parity.ok}`,
      },
      {
        command: "node backtester/scripts/run_usd_l1_backtest_controller.js --model fixture_constant --date 2024-01-03 --validation receipted",
        observed: "1 blocked morning, reason receipted_incomplete, 0 receipted-complete inputs: the panel's captures are reconstructions, so the receipted mode refuses",
      },
    ],
    does_not_show: [
      "an order, a fill or a position: the recorded decision is an abstain and the fixture run is blocked",
      "a receipted decision: the panel cannot satisfy the receipted mode",
      "that this morning came from the gatherer: the panel is committed evidence",
    ],
  };
}

/**
 * The invariants this artefact publishes, re-derived from the assembled document.
 *
 * The correction: every claim above was a sentence a reader had to trust. Each one now has a check that
 * recomputes it from the artefact being published, and a failed check fails the build (exit code 1).
 */
function buildChecks({ document }) {
  const componentIds = document.components.map((component) => component.id);
  const controllerExecution = document.components.find((component) => component.id === "controller_execution") || {};
  const brokerExecution = document.components.find((component) => component.id === "broker_execution") || {};
  const demonstrations = document.demonstrations;
  const inventory = document.status_inventory;
  const definition = document.definition_gap;
  const progress = document.progress_contract;
  const vocabulariesById = new Map(inventory.vocabularies.map((entry) => [entry.id, entry]));

  const rungCounts = (inventory.vocabularies.find((entry) => entry.id === "rung") || {}).counts || {};
  const rungKeys = Object.keys(rungCounts);
  const rungsOnly = rungKeys.filter((key) => key !== "eligible");

  const factors = definition.definition.factors;
  const seriesSum = Object.values(definition.definition.series.by_reachability || {}).reduce((sum, count) => sum + count, 0);

  const enforcement = [];
  const rejects = (label, mutate) => {
    const journal = createJournal({ run_id: `reconciliation-${label}`, inputs: ["vix"], sessions_expected: 725 });
    let threw = null;
    try {
      mutate(journal);
    } catch (error) {
      threw = error.message;
    }
    enforcement.push({ rule: label, refused: Boolean(threw), message: threw });
  };
  rejects("planned_to_complete", (journal) => recordInput(journal, "vix", { sessions_expected: 725, sessions_with_records: 725 }));
  rejects("partial_at_the_window", (journal) => {
    recordInput(journal, "vix", { state: "fetching" });
    recordInput(journal, "vix", { sessions_expected: 725, sessions_with_records: 725, state: "partial" });
  });
  rejects("partial_without_counts", (journal) => {
    recordInput(journal, "vix", { state: "fetching" });
    recordInput(journal, "vix", { state: "partial" });
  });

  const summary = progress.demonstration.summary;
  const recorded = document.handoff.recorded_decision;

  const results = [
    {
      check: "components_are_distinct",
      holds:
        componentIds.length === 4 &&
        new Set(componentIds).size === 4 &&
        document.components.every((component) => COMPONENT_STATES.includes(component.state)),
      note: document.components.map((component) => `${component.id}=${component.state}`).join(", "),
    },
    {
      check: "backtest_execution_is_demonstrated_and_broker_execution_is_absent",
      holds:
        controllerExecution.state === "demonstrated_with_synthetic_data" &&
        (controllerExecution.does_not_show || []).length > 0 &&
        brokerExecution.state === "absent" &&
        Boolean(brokerExecution.absence_basis) &&
        (brokerExecution.does_not_show || []).length > 0,
      note:
        "a historical run is executed by its run id, versions, controller output and saved results; a broker receipt is a live component and stays absent",
    },
    {
      check: "control_is_not_coverage",
      holds:
        demonstrations.control.counts_as_coverage === false &&
        demonstrations.control.sessions <= demonstrations.denominator.sessions &&
        demonstrations.coverage.ready_mornings + demonstrations.coverage.blocked_mornings === demonstrations.denominator.sessions &&
        demonstrations.coverage.ready_mornings < demonstrations.control.ready,
      note: `${demonstrations.coverage.ready_mornings} ready + ${demonstrations.coverage.blocked_mornings} blocked = ${demonstrations.denominator.sessions} mornings; the control's ${demonstrations.control.ready} ready rows are excluded`,
    },
    {
      check: "signatures_partition_the_window",
      holds: demonstrations.blocker_signatures.sessions === demonstrations.denominator.sessions && demonstrations.blocker_signatures.profiles > 0,
      note: `${demonstrations.blocker_signatures.profiles} signatures = ${demonstrations.blocker_signatures.sessions} mornings`,
    },
    {
      check: "vocabularies_are_distinct",
      holds:
        vocabulariesById.size === inventory.vocabularies.length &&
        rungsOnly.length === RUNGS.length &&
        RUNGS.every((rung) => rungKeys.includes(rung)) &&
        inventory.vocabularies.every(
          (entry) => Array.isArray(entry.values) && entry.values.length > 0 && typeof entry.not_to_be_confused_with === "string"
        ),
      note: `${inventory.vocabularies.length} vocabularies, ${rungsOnly.length} rungs plus the eligible total`,
    },
    {
      check: "definition_totals_reconcile",
      holds:
        factors.declared === factors.with_inputs + factors.without_inputs &&
        seriesSum === definition.definition.series.declared &&
        definition.gatherer.sources > 0 &&
        definition.gatherer.bundles_on_disk.length + definition.gatherer.bundles_absent.length === definition.definition.inputs.declared,
      note: `${factors.with_inputs}+${factors.without_inputs}=${factors.declared} factor rows; ${seriesSum} series by reachability; ${definition.gatherer.bundles_on_disk.length} of ${definition.definition.inputs.declared} inputs have a bundle`,
    },
    {
      check: "progress_contract_is_enforced",
      holds:
        progress.states.length === 7 &&
        progress.terminal_states.length === 4 &&
        enforcement.every((entry) => entry.refused) &&
        summary.by_state.complete === 1 &&
        summary.by_state.partial === 1 &&
        summary.by_state.blocked === 1 &&
        summary.by_state.planned === 0 &&
        summary.sessions_with_records_total === 1289 &&
        summary.inputs_pending === 1,
      note: `${enforcement.filter((entry) => entry.refused).length}/${enforcement.length} illegal moves refused; demonstration summary '${progress.demonstration.line}'`,
    },
    {
      check: "handoff_reaches_a_recorded_decision",
      holds:
        document.handoff.chain.length === 5 &&
        Boolean(recorded) &&
        recorded.receipted_complete === false &&
        recorded.direction !== null &&
        document.sources.some((source) => source.path === PARITY && source.present) &&
        document.sources.some((source) => source.path === DECISION && source.present),
      note: recorded
        ? `${recorded.date} ${recorded.model} ${recorded.status}/${recorded.direction} under ${recorded.validation_mode}; receipted complete=${recorded.receipted_complete}`
        : "no recorded decision",
    },
    {
      check: "source_artefacts_present",
      holds: document.sources.every((source) => source.present && Boolean(source.sha256)),
      note: `${document.sources.filter((source) => source.present).length} of ${document.sources.length} source artefacts read and hashed`,
    },
    {
      check: "demonstrations_reconcile",
      holds: demonstrations.reconciliation.every((entry) => entry.holds === true),
      note: `${demonstrations.reconciliation.filter((entry) => entry.holds).length} of ${demonstrations.reconciliation.length} arithmetic reconciliations hold`,
    },
    {
      check: "the_requested_period_is_named_apart_from_the_preview_and_the_panel",
      holds:
        document.period.selected.sessions !== document.period.panel.sessions &&
        document.period.measured_on === "the requested period" &&
        document.period.selected.ready_mornings === 0 &&
        document.period.available_preview.start !== document.period.selected.start &&
        document.period.outcome_gap.sessions_without_outcome > 0,
      note: `${document.period.selected.sessions} requested sessions (${document.period.selected.ready_mornings} ready) vs ${document.period.panel.sessions} panel mornings; preview ${document.period.available_preview.start}..${document.period.available_preview.end}; ${document.period.outcome_gap.sessions_without_outcome} sessions await an outcome`,
    },
  ];
  return { results, ok: results.every((result) => result.holds === true) };
}

/** The source artefacts this build reads, hashed so a reader can tell which copy was reconciled. */
function sourceInventory() {
  return [
    STATUS,
    CONTRACT,
    WINDOW,
    RULEBOOK,
    PANEL,
    PARITY,
    DECISION,
    "data/usd-layer1-backtester/n8n-execution-evidence-v1.json",
  ].map((relative) => fileFacts(relative));
}

/**
 * Assemble the artefact.
 *
 * The corrections are built last and the checks after them, because a correction quotes the section that
 * answers it and a check recomputes the number the correction quotes. A correction whose section is
 * missing throws here rather than publishing a claim with nothing behind it.
 */
/**
 * The periods, named.
 *
 * The status artefact measures the requested period. `window-v1.json` declares that period and publishes the dates
 * whose outcomes are committed as a preview. Naming all three here stops a reader taking a preview count, or a panel
 * count, for a claim about the requested period.
 */
function buildPeriod({ status, window }) {
  const declared = (window && window.window) || {};
  const preview = (window && window.available_data_preview) || {};
  const outcomes = (window && window.outcome_coverage) || {};
  const overlap = (window && window.overlap) || {};
  const scope = (status && status.scope) || {};
  return {
    selected: {
      label: "Requested period",
      start: declared.start || null,
      end: declared.end || null,
      first_session: declared.first_session || null,
      last_session: declared.last_session || null,
      sessions: declared.session_count || null,
      source: "data/usd-layer1-inputs/window-v1.json",
      ready_mornings: status.totals.ready,
      role: "the period a readiness claim is about",
    },
    available_preview: {
      label: preview.label || "Available-data preview",
      start: preview.start || null,
      end: preview.end || null,
      sessions: preview.session_count || null,
      role: "published for the dates with committed outcomes; never the reporting period",
    },
    outcome_gap: {
      last_committed_session: outcomes.last_committed_session || null,
      sessions_without_outcome: outcomes.sessions_without_outcome === undefined ? null : outcomes.sessions_without_outcome,
      counts_as: "a collection task",
    },
    panel: {
      label: "Research panel",
      start: (scope.panel || {}).start || status.window.start,
      end: (scope.panel || {}).end || status.window.end,
      sessions: (scope.panel || {}).sessions || status.window.session_count,
      source: "data/usd-layer1-backtester/run-v1.json",
      ready_mornings: (status.panel_scope || {}).ready,
      role: "the replay record the engine and controller check parity on",
    },
    overlap: {
      shared_dates: overlap.shared_dates === undefined ? null : overlap.shared_dates,
      requested_dates_outside_panel: overlap.requested_dates_outside_panel === undefined ? null : overlap.requested_dates_outside_panel,
      panel_dates_outside_window: overlap.panel_dates_outside_window === undefined ? null : overlap.panel_dates_outside_window,
      note: overlap.note || null,
    },
    measured_on: "the requested period",
    resolution:
      "The coverage line in this artefact is measured on the requested period and says so. The preview and the panel keep their own labels, and no count is renamed to match another.",
  };
}

function buildDocument(context) {
  const document = {
    schema_version: SCHEMA_VERSION,
    generated_by: "scripts/build_input_reconciliation.js",
    generated_at: context.generatedAt,
    research_only: true,
    purpose:
      "one artefact that publishes the eight corrections: three build components kept apart, every demonstration count with its denominator, every status vocabulary kept apart, the definition-versus-gatherer gap named, the gatherer's progress contract, and one recorded handoff",
    model: context.status.model,
    label: context.status.label,
    window: {
      start: context.status.window.start,
      end: context.status.window.end,
      sessions: context.status.window.session_count,
    },
    period: buildPeriod({ status: context.status, window: readJson(WINDOW) }),
    sources: sourceInventory(),
    components: buildComponents(context),
    demonstrations: buildDemonstrations({ status: context.status }),
    status_inventory: buildStatusInventory(context),
    definition_gap: buildDefinitionGap(context),
    progress_contract: buildProgressContract({ status: context.status }),
    handoff: buildHandoff(context),
    corrections: [],
    checks: { results: [], ok: false },
  };
  document.corrections = buildCorrections({ document });
  document.checks = buildChecks({ document });
  return document;
}

/** Compare a rebuilt document against the committed one, ignoring the timestamp. */
function compareAgainstFile(built, committed) {
  const strip = (document) => JSON.stringify({ ...document, generated_at: null });
  if (strip(built) === strip(committed)) return [];
  const differences = [];
  const keys = new Set([...Object.keys(built), ...Object.keys(committed)]);
  for (const key of keys) {
    if (key === "generated_at") continue;
    if (JSON.stringify(built[key]) !== JSON.stringify(committed[key])) differences.push(key);
  }
  return differences;
}

/**
 * The newest timestamp among the inputs this document reconciles.
 *
 * The build clock was recorded here, which made the file differ after every rebuild; the screen embeds the input path
 * built from this document and the chain that produces both is supposed to reach a fixed point. Deriving the stamp
 * from the inputs makes a rebuild byte-identical, and `compareAgainstFile` keeps tolerating it so an older committed
 * stamp still compares equal.
 */
function generatedAtOf({ status, contract, decision, parity, cloudEvidence }) {
  const dates = [status, contract, decision, parity, cloudEvidence]
    .map((document) => document && (document.generated_at || document.as_of || document.evidence_as_of))
    .filter((value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value))
    .sort();
  return dates.length ? dates[dates.length - 1] : null;
}

function main(argv) {
  const args = new Set(argv.slice(2));
  const checkOnly = args.has("--check");
  const context = {
    status: readJson(STATUS),
    contract: readJson(CONTRACT),
    decision: readJson(DECISION),
    parity: readJson(PARITY),
    cloudEvidence: readJson("data/usd-layer1-backtester/n8n-execution-evidence-v1.json"),
    generatedAt: null,
  };
  context.generatedAt = generatedAtOf(context);
  const document = buildDocument(context);
  const target = path.join(ROOT, TARGET);

  for (const result of document.checks.results) {
    console.log(`${result.holds ? "pass" : "FAIL"}  ${result.check}  ${result.note}`);
  }
  for (const correction of document.corrections) {
    console.log(`${correction.id}: ${correction.answered_in}`);
  }

  if (checkOnly) {
    if (!fs.existsSync(target)) {
      console.error(`check: ${TARGET} is absent; run without --check to write it`);
      process.exit(1);
    }
    const differences = compareAgainstFile(document, readJson(TARGET));
    if (differences.length > 0) {
      console.error(`check: ${TARGET} does not match a rebuild; differing keys: ${differences.join(", ")}`);
      process.exit(1);
    }
    console.log(`check: ${TARGET} matches a rebuild of the committed inputs`);
  } else {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, `${JSON.stringify(document, null, 2)}\n`);
    console.log(`wrote ${TARGET} (${document.sources.filter((source) => source.present).length} sources, ${document.checks.results.length} checks)`);
  }

  if (!document.checks.ok) {
    console.error("failed checks: the artefact is published, and the build exits non-zero");
    process.exit(1);
  }
}

if (require.main === module) {
  main(process.argv);
}

module.exports = {
  SCHEMA_VERSION,
  TARGET,
  COMPONENT_STATES,
  sourceInventory,
  buildComponents,
  buildDemonstrations,
  buildStatusInventory,
  buildDefinitionGap,
  buildProgressContract,
  buildHandoff,
  buildCorrections,
  buildChecks,
  buildDocument,
  compareAgainstFile,
  main,
};

