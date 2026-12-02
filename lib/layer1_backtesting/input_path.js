/**
 * The input path: what the workflow is waiting on, in plain English.
 *
 * The reconciliation artefact answers eight questions for a reader who already knows the vocabulary. This module
 * turns the same evidence into what an operator needs: one page that says which period each count belongs to,
 * which workstreams are done, what each blocker actually is, who acts next, and how execution is shown apart from
 * readiness.
 *
 * Two rules this file exists to keep:
 *
 * 1. Readiness is measured on the selected window (521 sessions), never on the research panel (725 mornings).
 *    The panel is a replay record; the window is the reporting period. Both numbers are published side by side,
 *    with the figure that uses them.
 * 2. Collecting an input is not covering it. A gatherer that reports `complete 725/725` proves the fetch worked.
 *    Coverage needs the input fresh, clocked and identified at 05:00 on the reporting period, which is a
 *    different count with a different denominator.
 *
 * Everything is derived from committed artefacts plus one live controller run, so the page cannot drift from the
 * repository. Research only.
 */
"use strict";

const controller = require("../../backtester/lib/usd_layer1_backtester/backtest_controller");
const acquire = require("./h1_acquire");

/** The dates as stated in the handover, kept here so the reconciliation can be checked rather than asserted. */
const STATED_PERIOD = Object.freeze({ start: "2024-12-01", end: "2026-11-30" });

const MS_PER_DAY = 86400000;

function utc(text) {
  return Date.parse(`${text}T00:00:00Z`);
}

function daysBetween(start, end) {
  if (!start || !end) return null;
  return Math.round((utc(end) - utc(start)) / MS_PER_DAY);
}

/** Weekdays between two inclusive ISO dates. The contract excludes no holiday, so this is the session count. */
function weekdaysBetween(start, end) {
  if (!start || !end) return null;
  let count = 0;
  for (let ms = utc(start); ms <= utc(end); ms += MS_PER_DAY) {
    const day = new Date(ms).getUTCDay();
    if (day !== 0 && day !== 6) count += 1;
  }
  return count;
}

function isWeekday(text) {
  const day = new Date(utc(text)).getUTCDay();
  return day !== 0 && day !== 6;
}

/**
 * The period reconciliation.
 *
 * The handover said 1 December 2024 to 30 November 2026 over 521 sessions; the screen said 725. Both numbers are
 * correct and they are not the same quantity. This block proves which is which from the committed artefacts.
 */
function buildPeriod({ window, run, status }) {
  const declared = (window && window.window) || {};
  const selected = {
    label: "Selected reporting window",
    start: declared.start || null,
    end: declared.end || null,
    sessions: declared.session_count || weekdaysBetween(declared.start, declared.end),
    requested_start: declared.requested_start || null,
    requested_start_is_weekday: declared.requested_start ? isWeekday(declared.requested_start) : null,
    basis: declared.basis || null,
    eligibility_rule: declared.eligibility_rule || null,
    source: "data/usd-layer1-inputs/window-v1.json",
    role: "the period every readiness share on this page is measured on",
  };

  const runBlock = (run && run.run) || {};
  const range = runBlock.date_range || {};
  const panel = {
    label: "Research panel",
    start: range.start || runBlock.first_date || null,
    end: range.end || runBlock.last_date || null,
    sessions: runBlock.sessions_eligible || (run && run.sessions ? run.sessions.length : null),
    source: "data/usd-layer1-backtester/run-v1.json",
    role: "the replayed panel the engine and controller check parity on; never a readiness denominator",
  };

  const statedSessions = weekdaysBetween(STATED_PERIOD.start, STATED_PERIOD.end);
  const stated = {
    label: "The dates as stated in the handover",
    start: STATED_PERIOD.start,
    end: STATED_PERIOD.end,
    sessions: statedSessions,
    matches_selected_count: statedSessions === selected.sessions,
    shift_from_selected_days: daysBetween(selected.start, STATED_PERIOD.start),
    end_shift_days: daysBetween(selected.end, STATED_PERIOD.end),
  };

  const overlap = (window && window.overlap) || {};
  const statusWindow = (status && status.window) || {};

  return {
    selected,
    panel,
    stated,
    overlap: {
      shared_dates: overlap.shared_dates || null,
      panel_dates_outside_window: overlap.panel_dates_outside_window || null,
      note:
        overlap.note ||
        "The window is not the panel: they share dates, but the window's inputs are assembled from stored observations and no panel value is reused as an input.",
    },
    status_artefact: {
      path: "data/usd-layer1-backtester/input-status-v1.json",
      measured_on: statusWindow.session_count === panel.sessions ? "panel" : "selected",
      sessions: statusWindow.session_count || null,
      requested_start: statusWindow.requested_start || null,
      start_snapped: statusWindow.start_snapped === undefined ? null : statusWindow.start_snapped,
      shortfall_days: statusWindow.shortfall_days === undefined ? null : statusWindow.shortfall_days,
    },
    resolution: {
      verdict:
        "Both counts are right. 521 is the selected reporting window; 725 is the research panel. Readiness is measured on the selected window and the panel counts stay labelled as panel counts.",
      stated_count_is_correct: stated.matches_selected_count,
      readiness_denominator: selected.sessions,
      panel_never_relabelled: true,
      figures: [
        {
          figure: "readiness, coverage and the blocker partition",
          denominator: selected.sessions,
          reason: "a readiness claim is a claim about the reporting period",
        },
        {
          figure: "controller parity, engine replay and the recorded decision chain",
          denominator: panel.sessions,
          reason: "these reproduce the stored panel, so they are panel-scoped by construction",
        },
      ],
    },
    explanation: [
      `The handover asked for ${stated.start} to ${stated.end}. Those dates contain ${statedSessions} weekdays and so does the committed window, so the 521 in the handover is the right count.`,
      `The committed window is ${selected.start} to ${selected.end}: its last date is the last session with committed outcomes, so a window ending ${STATED_PERIOD.end} would leave seven weeks with no outcome to score against, and its start sits ${stated.shift_from_selected_days} days after the committed start.`,
      `The 725 is the research panel, ${panel.start} to ${panel.end}. It is a replay record: the engine and the controller reproduce stored decisions against it.`,
      `The window and the panel share ${overlap.shared_dates || selected.sessions} dates, and the panel carries ${overlap.panel_dates_outside_window || "—"} dates outside the window. The panel was not wrong; it was being used as the denominator for a question about the window.`,
      `So this page divides readiness by ${selected.sessions}, keeps ${panel.sessions} on the panel-scoped figures, and makes each figure name its own denominator.`,
    ],
  };
}

/**
 * The eight workstreams.
 *
 * The numbering follows the order the corrections were raised, which is why WS1 is the component split and WS2
 * the demonstration counts. Each row carries the correction id it answers, so a renumbering cannot detach a row
 * from its evidence: the correction id and the check name are the durable links.
 */
const WORKSTREAM_SPECS = Object.freeze([
  {
    id: "WS1",
    correction: "component_split",
    title: "Separate the three build components",
    owner: "Reporting & screen",
    owner_basis: "scripts/build_input_reconciliation.js#buildComponents",
    status: "done",
    next: "Keep the execution row empty until an artefact carries an order id and a broker receipt.",
    blocker: null,
  },
  {
    id: "WS2",
    correction: "demonstration_counts",
    title: "Publish demonstration counts that cannot be added to coverage",
    owner: "Reporting & screen",
    owner_basis: "scripts/build_input_reconciliation.js#buildDemonstrations",
    status: "done",
    next: "Carry the coverage denominator into the interface, so no reader has to infer which period a count belongs to.",
    blocker: null,
  },
  {
    id: "WS3",
    correction: "blocker_partition",
    title: "Partition the window by blocker signature",
    owner: "Reporting & screen",
    owner_basis: "scripts/build_input_reconciliation.js#buildDemonstrations",
    status: "done",
    next: "Re-partition on the selected window so the signatures add up to 521 rather than to the panel.",
    blocker: null,
  },
  {
    id: "WS4",
    correction: "status_vocabularies",
    title: "Keep every status vocabulary in its own words",
    owner: "Reporting & screen",
    owner_basis: "scripts/build_input_reconciliation.js#buildStatusInventory",
    status: "done",
    next: "Expand the vocabulary inline on the page rather than in a footnote.",
    blocker: null,
  },
  {
    id: "WS5",
    correction: "definition_gap",
    title: "Separate the model definition from the gatherer",
    owner: "Model definition",
    owner_basis: "data/usd-layer1-inputs/contract-v1.json#unresolved",
    status: "in_progress",
    next:
      "Take the two specification decisions that unblock the gap: which contract is the headline denominator, and which input-less rows are declared unmeasurable rather than fetched.",
    blocker: "Twelve unresolved contract rows, one of which (U1) is an owner decision about the denominator.",
  },
  {
    id: "WS6",
    correction: "progress_contract",
    title: "Enforce gatherer progress instead of describing it",
    owner: "Data collection",
    owner_basis: "lib/layer1_backtesting/h1_progress.js",
    status: "done",
    next: "Publish the same contract from a live gatherer run, not only from the build demonstration.",
    blocker: "The gatherer has no schedule, so the only progress it can report today is the build demonstration.",
  },
  {
    id: "WS7",
    correction: "handoff",
    title: "Record the handoff to a decision",
    owner: "Backtest controller",
    owner_basis: "data/usd-layer1-backtester/decision-2024-01-03-challenger.json",
    status: "done",
    next:
      "Re-run the handoff on the first morning that carries every input, so the path is demonstrated from a full set rather than from a blocked one.",
    blocker: "No morning in the window carries every input, so the full-set path cannot be recorded yet.",
  },
  {
    id: "WS8",
    correction: "execution_claim",
    title: "Prove execution separately from readiness",
    owner: "Backtest controller",
    owner_basis: "backtester/lib/usd_layer1_backtester/backtest_controller.js#runBacktest",
    status: "done",
    next:
      "Replace the synthetic fixture with a recorded run once one full morning exists; until then the label stays synthetic.",
    blocker: null,
  },
]);

/** Each row's plain explanation, kept apart from the spec so a status change never rewrites the prose. */
const WORKSTREAM_PLAIN = Object.freeze({
  WS1: "The interface, the controller connection and execution are three different things. Two exist and one does not, and the page used to let a reader assume all three were finished.",
  WS2: "A count from a one-input control run, or from a subset of the window, is a demonstration. Coverage is one number with one denominator and it only moves when a full morning becomes ready.",
  WS3: "Every morning gets exactly one signature naming the inputs that blocked it, so the signatures add up to the window and the largest blocker can be read straight off the table.",
  WS4: "Eligible, ready, allowed, complete and verified are five different words that were being used as if they were one. Each now says what it means and what it must not be read as.",
  WS5: "The definition asks for 25 factor rows and 17 series; the gatherer fetches 8 sources. The difference is a named gap, not a percentage, and closing it needs decisions as well as data.",
  WS6: "A fetch reports planned, fetching, partial, complete, missing, blocked or failed, and the module refuses moves that would hide a failure or let a partial count as coverage.",
  WS7: "Five steps from model selection to a saved decision, each reproducible. The recorded morning ends in NO_CALL because eight inputs were missing: that is the missing-input path working.",
  WS8: "Readiness is a data question and execution is a plumbing question. A synthetic fixture goes through model selection, the controller and an outcome with no claim about the model's skill.",
});

function buildWorkstreams({ period, reconciliation }) {
  const demo = (reconciliation && reconciliation.demonstrations) || {};
  const results = (reconciliation && reconciliation.checks && reconciliation.checks.results) || [];
  const corrections = new Map(((reconciliation && reconciliation.corrections) || []).map((entry) => [entry.id, entry]));
  const signatures = demo.blocker_signatures || {};

  return WORKSTREAM_SPECS.map((spec) => {
    const correction = corrections.get(spec.correction) || null;
    const check = correction ? results.find((result) => result.check === correction.check) || null : null;
    return {
      id: spec.id,
      correction: spec.correction,
      title: spec.title,
      plain: WORKSTREAM_PLAIN[spec.id],
      owner: spec.owner,
      owner_basis: spec.owner_basis,
      status: spec.status,
      status_label: {
        done: "Done",
        in_progress: "In progress",
        blocked: "Blocked",
        not_started: "Not started",
      }[spec.status],
      next: spec.next,
      blocker: spec.blocker,
      detail:
        spec.id === "WS3" && signatures.sessions
          ? `${signatures.profiles} signatures covering ${signatures.sessions} mornings against the ${period.selected.sessions}-session window`
          : null,
      answered_in: correction ? correction.answered_in : null,
      check: correction ? correction.check : null,
      check_holds: check ? check.holds === true : false,
    };
  });
}

/**
 * Eligibility counted on the selected window rather than on the panel.
 *
 * `input-status-v1.json` publishes its own totals over the panel. The same per-morning rows are filtered to the
 * window's dates here, so the figure on the page can be checked against the artefact rather than one being
 * quietly substituted for the other.
 */
function buildInputCounts({ status, window }) {
  const inWindow = new Set(((window && window.sessions) || []).map((session) => session.date));
  const selected = ((status && status.dates) || []).filter((row) => inWindow.has(row.date));
  const blocked = new Map();
  for (const row of selected) {
    for (const key of new Set((row.blocked || []).map((entry) => entry.input))) {
      blocked.set(key, (blocked.get(key) || 0) + 1);
    }
  }
  const byInput = new Map();
  for (const input of (status && status.inputs) || []) {
    const count = blocked.get(input.key) || 0;
    byInput.set(input.key, {
      eligible: selected.length - count,
      blocked: count,
      sessions: selected.length,
      code: input.code,
    });
  }
  return {
    sessions: selected.length,
    panel_sessions: ((status && status.dates) || []).length,
    ready: selected.filter((row) => row.ready === true).length,
    byInput,
  };
}

/**
 * The blockers, one card each.
 *
 * Every card answers the same four questions in the same order: what is missing, why it matters, who acts, and
 * what the next action is. The technical pointer is carried alongside rather than instead, so a reader who wants
 * the vocabulary can open it and a reader who does not is never forced through it.
 */
function buildBlockers({ contract, reconciliation, period, counts }) {
  const definition = (reconciliation && reconciliation.definition_gap) || {};
  const gap = definition.definition || {};
  const unresolved = (contract && contract.unresolved) || [];
  const denominator = period.selected.sessions;
  const goldBlocked = acquire.SOURCES.gold.blocked;
  const calendarBlocked = acquire.SOURCES.calendar.blocked;
  const gold = counts.byInput.get("gold") || { eligible: 0, blocked: denominator };
  const calendar = counts.byInput.get("calendar") || { eligible: 0, blocked: denominator };
  const vix = counts.byInput.get("vix") || { eligible: 0, blocked: denominator };

  return [
    {
      id: "gold_lbma",
      title: "The gold price series cannot be reached",
      severity: "blocking",
      status: "open",
      what_is_missing: `Nothing at all: ${gold.eligible} of ${denominator} sessions in the window have a gold value, and no gold bundle exists in the evidence store.`,
      why_it_matters:
        "Gold is one of the nine inputs the H1 candidate reads, and the model needs six of nine to speak. Its absence also removes one cross-market check on the dollar, so a partial recovery would still change the reading.",
      who: "Owner, for the licence decision; data collection, for the import",
      next_action: goldBlocked.next_action,
      evidence: goldBlocked.evidence,
      technical: {
        code: goldBlocked.code,
        source: "lib/layer1_backtesting/h1_acquire.js#SOURCES.gold.blocked",
        series: acquire.SOURCES.gold.series,
      },
    },
    {
      id: "calendar_rule",
      title: "The economic calendar cannot pass its own freshness rule",
      severity: "blocking",
      status: "open",
      what_is_missing: `A calendar value that survives the audit: ${calendar.eligible} of ${denominator} sessions have one. This is a rule defect, not an unreachable source.`,
      why_it_matters:
        "Freshness is measured on how old the record is, and a release schedule is published weeks before the days it describes, so a correct calendar always fails. Every morning therefore carries a blocked input that no fetch can fix.",
      who: "Model definition, as a versioned rule change",
      next_action: calendarBlocked.next_action,
      evidence: calendarBlocked.evidence,
      technical: {
        code: calendarBlocked.code,
        source: "lib/layer1_backtesting/h1_acquire.js#SOURCES.calendar.blocked",
        series: acquire.SOURCES.calendar.series,
      },
    },
    {
      id: "receipts_absent",
      title: "No morning can prove its inputs were in hand at 05:00",
      severity: "blocking",
      status: "open",
      what_is_missing:
        "Receipt timestamps. Structural validation accepts every panel morning, but the receipted gate completes on none of them, because the stored observations carry an inferred clock rather than a recorded arrival time.",
      why_it_matters:
        "The point of the cutoff is that the value was knowable before it. Without a receipt the model could be reading a figure published later the same day, and no amount of historical collection changes that.",
      who: "Data collection, for new observations; the backtest controller already refuses the rest",
      next_action:
        "Record received_at_utc at fetch time on every new observation, keep the reconstructed clock on the historical rows, and let the receipted gate stay closed until a fetch has actually produced receipts.",
      evidence:
        "Every historical record carries received_at_utc = null, and a reconstructed clock is not a receipt. See lib/layer1_backtesting/h1_acquire.js#CLOCK_POLICY.",
      technical: {
        code: "receipted_incomplete",
        source: "backtester/lib/usd_layer1_backtester/backtest_controller.js#validateSnapshot",
      },
    },
    {
      id: "definition_gap",
      title: "Seven factor rows have no input, and twelve rows are undecided",
      severity: "blocking",
      status: "open",
      what_is_missing: `${gap.factors ? gap.factors.without_inputs : "—"} of ${gap.factors ? gap.factors.declared : "—"} declared factor rows have no input at all, and ${unresolved.length} contract rows are unresolved.`,
      why_it_matters:
        "A row with no input cannot be read by any model, so it can neither be scored nor closed by collecting data. One of the unresolved rows is an owner decision about which contract is the headline, so the denominator itself is not yet fixed.",
      who: "Model definition; the headline-contract decision is the owner's",
      next_action:
        "Decide the two specification questions and publish the answers with the contract: which field vocabulary is the headline denominator, and which input-less rows are deliberately unmeasurable. The remaining rows then become ordinary collection work.",
      evidence: (unresolved.find((entry) => entry.id === "U1") || {}).what || null,
      technical: {
        code: "definition_gap",
        source: "data/usd-layer1-inputs/contract-v1.json#unresolved",
        unresolved_ids: unresolved.map((entry) => entry.id),
      },
    },
    {
      id: "collection_is_not_coverage",
      title: "Collected is not covered",
      severity: "informational",
      status: "explained",
      what_is_missing: `Nothing is missing from the VIX fetch: it covers ${vix.eligible + vix.blocked} of ${denominator} sessions and reports complete. Yet no morning is ready, because readiness needs all nine inputs at once.`,
      why_it_matters:
        "A gatherer that reports complete, or a source that returns every session, is a statement about a fetch. Coverage is a statement about a whole morning at 05:00, and it only moves when the last blocking input arrives.",
      who: "Reporting, so the two are never printed as one figure",
      next_action:
        "Read the gatherer column as fetch progress and the readiness column as coverage; the interface keeps them in separate columns for that reason.",
      evidence: `vix is the one input that is both collected and eligible on every window session (${vix.eligible}/${denominator}).`,
      technical: {
        code: "collection_vs_coverage",
        source: "data/usd-layer1-backtester/input-reconciliation-v1.json#status_inventory.collisions",
      },
    },
  ];
}

/**
 * Gatherer progress, per input, beside the coverage it does or does not buy.
 *
 * The state comes from the enforced progress contract; the verification column says what still stands between a
 * fetched series and a morning that could be read at 05:00. The two are never summed into one percentage.
 */
function buildGatherer({ status, reconciliation, counts, period }) {
  const definition = (reconciliation && reconciliation.definition_gap) || {};
  const gatherer = definition.gatherer || {};
  const perInput = new Map((gatherer.per_input || []).map((entry) => [entry.input, entry]));
  const progress = ((reconciliation && reconciliation.progress_contract) || {}).demonstration || {};
  const progressByInput = new Map(((progress.summary || {}).inputs || []).map((entry) => [entry.input, entry]));

  const rows = ((status && status.inputs) || []).map((input) => {
    const window = counts.byInput.get(input.key) || { eligible: 0, blocked: counts.sessions, sessions: counts.sessions };
    const gathered = perInput.get(input.key) || {};
    const run = progressByInput.get(input.key) || null;
    const source = acquire.SOURCES[input.key] || null;
    const blocked = (source && source.blocked) || null;
    return {
      input: input.key,
      label: input.label || input.key,
      collected: run ? run.state : null,
      collected_detail: run
        ? run.sessions_with_records === null
          ? `blocked ${run.blocked_code || ""}`.trim()
          : `${run.sessions_with_records}/${run.sessions_expected} sessions fetched`
        : gathered.eligible_of_sessions
          ? `bundle on disk, ${gathered.eligible_of_sessions} eligible`
          : "no bundle on disk",
      eligible_in_window: window.eligible,
      sessions_in_window: counts.sessions,
      coverage_code: window.code,
      verification_remaining: blocked
        ? blocked.code
        : gathered.code === "evidence_satisfied"
          ? "none: the receipt and the identity rung are the only things the receipted gate still needs"
          : "the full four-rung check on every morning of the window",
      source_reachable: source ? source.reachable : null,
      next_action: blocked ? blocked.next_action : null,
    };
  });

  return {
    rule:
      "Fetch progress and model coverage are different measurements. A complete fetch is a statement about a series; coverage is a statement about a whole morning at 05:00, and it only moves when the last blocking input arrives.",
    denominator: counts.sessions,
    panel_denominator: counts.panel_sessions,
    ready_mornings: counts.ready,
    rows,
    observed_run: (reconciliation && reconciliation.progress_contract && reconciliation.progress_contract.observed_run) || null,
    headline: {
      vix: rows.find((row) => row.input === "vix") || null,
      gold: rows.find((row) => row.input === "gold") || null,
    },
    note: period ? `Collected counts are quoted against the panel the fetch targets; coverage is quoted against the ${period.selected.sessions}-session window.` : null,
  };
}

/**
 * Execution shown apart from readiness.
 *
 * Two demonstrations, both labelled:
 *
 *   - the recorded one, which is real and ends in NO_CALL because eight of nine inputs were missing;
 *   - the synthetic one, which runs a caller-supplied constant model through the real controller on a real
 *     session, so model selection, validation, the decision, the market results and the outcome are all
 *     exercised end to end. It says nothing about any model's skill and is never counted as evidence.
 */
const FIXTURE_ADAPTER = Object.freeze({
  id: "screen_fixture",
  label: "Synthetic fixture model (not a trading model)",
  version: "synthetic-fixture-v1",
  source: "lib/layer1_backtesting/input_path.js",
  inputKeys: ["vix_level"],
  evaluate: () => ({ direction: "BULLISH", conviction: 3, raw_score: 1, reason: "synthetic fixture" }),
});

function buildExecution({ run, decision, reconciliation }) {
  const recorded = (reconciliation && reconciliation.handoff) || {};
  const chain = recorded.chain || [];
  const recordedDecision = (decision && decision.decisions && decision.decisions[0]) || null;

  let synthetic = null;
  if (run && run.sessions && run.sessions.length) {
    const date = recordedDecision ? recordedDecision.date : run.sessions[0].date;
    const report = controller.runBacktest({ dataset: run, adapter: FIXTURE_ADAPTER, dates: [date] });
    const outcome = report.decisions[0] || null;
    synthetic = {
      label: "Synthetic",
      synthetic: true,
      counts_as_evidence: false,
      date,
      model: {
        id: report.layer1.id,
        label: report.layer1.label,
        version: report.layer1.version,
        selected_by: "caller-supplied adapter, resolved through the same seam a registered model uses",
      },
      validation: outcome
        ? {
            mode: outcome.validation.mode,
            accepted: outcome.validation.accepted,
            cutoff_at_utc: outcome.validation.cutoff_at_utc,
            inputs_declared: outcome.validation.inputs.declared,
            inputs_present: outcome.validation.inputs.present,
          }
        : null,
      call: outcome
        ? {
            status: outcome.status,
            direction: outcome.call.direction,
            conviction: outcome.call.conviction,
            raw_score: outcome.call.raw_score,
            missing_inputs: outcome.call.missing_inputs,
          }
        : null,
      results: outcome ? outcome.results : null,
      outcomes: outcome
        ? Object.fromEntries(
            Object.entries(outcome.outcomes).map(([market, entry]) => [
              market,
              { direction: entry.direction, move_pct: entry.move_pct, present: entry.present },
            ])
          )
        : null,
      tally: report.summary.pooled,
      sentence:
        "A synthetic constant model was selected, handed the same validated snapshot the recorded run used, and produced a decision, four market results and a scored outcome. The plumbing works; the number is not a result.",
    };
  }

  return {
    separation:
      "Readiness asks whether the data was there. Execution asks whether a decision can be selected, validated, produced, written down and reproduced. A morning can fail the first and still prove the second, and this page shows them as two separate rows.",
    recorded: {
      label: "Recorded",
      synthetic: false,
      counts_as_evidence: true,
      question: recorded.question || null,
      answer: recorded.answer || null,
      chain,
      decision: recordedDecision
        ? {
            path: "data/usd-layer1-backtester/decision-2024-01-03-challenger.json",
            date: recordedDecision.date,
            model: recordedDecision.model,
            model_version: recordedDecision.model_version,
            status: recordedDecision.status,
            validation_mode: recordedDecision.validation.mode,
            validation_accepted: recordedDecision.validation.accepted,
            inputs_declared: recordedDecision.validation.inputs.declared,
            inputs_present: recordedDecision.validation.inputs.present,
            inputs_missing: recordedDecision.validation.inputs.missing,
            receipted_complete: recordedDecision.validation.receipted.complete,
            direction: recordedDecision.call.direction,
            usable_mechanisms: recordedDecision.call.usable_mechanisms,
            reason: recordedDecision.call.reason,
            results: recordedDecision.results,
            participation: decision && decision.summary ? decision.summary.participation : null,
          }
        : null,
      proves:
        "The missing-input path: the model was selected, the morning validated structurally, the minimum-inputs gate refused to speak, the missing inputs were named, and the whole thing was written to disk and replayed identically.",
      does_not_prove:
        "That the model can trade. Nothing here is a performance figure, and the four outcomes that existed were not scored because no call was made.",
    },
    synthetic_block: synthetic,
  };
}

/**
 * The model definition, kept apart from collection.
 *
 * Which rules actually run, which rows are still undecided, and which concrete specification is ready for a
 * decision. A rule counts as executable only when a module reads it on a real morning, so naming a file here is
 * a claim that can be checked by opening that file.
 */
function buildDefinition({ book, rules, contract, reconciliation }) {
  const rows = (book && book.rows) || [];
  const openJudgements = rows.filter((row) => (row.open_judgement || "").trim() !== "");
  const unresolved = (contract && contract.unresolved) || [];
  const eligibility = (rules && rules.eligibility) || {};
  const tradeRule = (rules && rules.trade_rule) || {};
  const minimumSignals = eligibility.min_usable_signals === undefined ? 6 : eligibility.min_usable_signals;

  return {
    rulebook: {
      version: (book && book.version) || null,
      status: (book && book.status) || null,
      frozen_on: (book && book.frozen_on) || null,
      rows: rows.length,
      rows_with_open_judgement: openJudgements.length,
      open_judgement_ids: openJudgements.map((row) => row.open_judgement),
    },
    decision_rules: {
      version: (rules && rules.version) || null,
      status: (rules && rules.status) || null,
      families: Object.keys((rules && rules.families) || {}).length,
      bands: ((rules && rules.bands) || []).length,
      min_usable_signals: eligibility.min_usable_signals === undefined ? null : eligibility.min_usable_signals,
      min_usable_families: eligibility.min_usable_families === undefined ? null : eligibility.min_usable_families,
      volatility_gate: eligibility.volatility_gate || null,
      trade_min_band: tradeRule.min_band === undefined ? null : tradeRule.min_band,
    },
    executable: [
      {
        rule: "One snapshot per morning, taken at 05:00 Europe/London, scored to +24h",
        where: "backtester/lib/usd_layer1_backtester/backtest_controller.js#validateSnapshot",
        why_it_runs: "every morning in the recorded panel is validated against the same cutoff before a model sees it",
      },
      {
        rule: `A model may speak only with at least ${minimumSignals} usable signals`,
        where: "backtester/lib/usd_layer1_backtester/challenger.js",
        why_it_runs: "the recorded 2024-01-03 morning has 1 usable mechanism against a minimum of 6 and returns NO_CALL rather than a direction",
      },
      {
        rule: "A direction becomes a trade only at or above the band floor",
        where: "backtester/lib/usd_layer1_backtester/current_model.js",
        why_it_runs: "the abstention count in the panel comes from this rule, and abstentions are counted separately from blocks",
      },
      {
        rule: "The legacy 25-factor book stays CONFIG_BLOCKED",
        where: "backtester/lib/usd_layer1_backtester/model_registry.js",
        why_it_runs: "the strict gate refuses to open for it on every morning, which is why its row reads blocked rather than bad",
      },
      {
        rule: "Two validation modes: structural (provenance recorded) and receipted (arrival proven)",
        where: "backtester/lib/usd_layer1_backtester/backtest_controller.js#VALIDATION_MODES",
        why_it_runs: "the panel is structurally accepted on every morning and receipted on none, and the two are reported separately",
      },
      {
        rule: "A gatherer input moves through planned, fetching, partial, complete, missing, blocked or failed",
        where: "lib/layer1_backtesting/h1_progress.js",
        why_it_runs: "the build calls the module and fails if a partial is counted as coverage",
      },
    ],
    spec_ready: [
      {
        id: "spec-headline-contract",
        question: "Which field vocabulary is the headline readiness denominator?",
        detail:
          "The intended book declares 23 prepared fields across 25 rows; the H1 candidate declares 9 source series. Neither contains the other and they disagree row by row, so one must be named as the headline and the other reported beside it.",
        owner: "Owner",
        consequence: "Until it is named, every readiness count is a count against an unnamed contract.",
        already_published_at: "data/usd-layer1-inputs/contract-v1.json#unresolved (U1)",
      },
      {
        id: "spec-calendar-freshness",
        question: "Is calendar freshness measured on the schedule vintage or on the record's age?",
        detail:
          "A release schedule is published weeks before the days it describes, so measuring freshness on age makes a correct calendar fail on every morning. The candidate change measures freshness on the vintage: published at or before the cutoff, describing the window being read.",
        owner: "Model definition",
        consequence: "This one rule change removes a blocker from every morning in the window without collecting anything.",
        already_published_at: "lib/layer1_backtesting/h1_acquire.js#SOURCES.calendar.blocked.next_action",
      },
      {
        id: "spec-unmeasurable-rows",
        question: "Which of the seven input-less factor rows are deliberately unmeasurable?",
        detail:
          "Four rows are already marked excluded or unmeasurable. The rest need the same treatment, so the denominator stops counting rows no fetch could ever satisfy.",
        owner: "Model definition",
        consequence: "The definition gap becomes a closed list of collection work instead of an open percentage.",
        already_published_at: "data/usd-layer1-inputs/contract-v1.json#factors",
      },
    ],
    unresolved: unresolved.map((entry) => ({
      id: entry.id,
      scope: entry.scope,
      what: entry.what,
      next_action: entry.next_action,
      owner: entry.scope === "contract" ? "Owner, then model definition" : "Model definition",
    })),
    open_judgements: openJudgements.map((row) => ({ row: row.id, judgement: row.open_judgement })),
    reconciliation_note: (reconciliation && reconciliation.definition_gap && reconciliation.definition_gap.note) || null,
  };
}

/**
 * The words, once.
 *
 * Every term carries a plain reading first and the technical definition second, because the collision the
 * reconciliation found is that one word was doing several jobs. The page shows the plain line and puts the rest
 * behind an expander.
 */
const VOCABULARY = Object.freeze([
  {
    term: "Ready",
    plain: "The whole morning could be read: every input the model needs was there, in time, with a name.",
    technical: "All four rungs pass on all declared inputs for that morning: present, fresh, clocked, identified.",
    must_not_be_read_as: "Not `any input present`, and not `the run completed`.",
  },
  {
    term: "Eligible",
    plain: "One input, on one morning, survived every check that input has.",
    technical: "A cell count: one declared input x one session.",
    must_not_be_read_as: "Not a morning count. A morning can have eight eligible inputs and still not be ready.",
  },
  {
    term: "Collected",
    plain: "The fetch worked and the series has rows.",
    technical: "The gatherer reached its terminal state for that input: complete, partial or blocked.",
    must_not_be_read_as: "Not coverage. Complete collection of one series leaves the morning blocked.",
  },
  {
    term: "Allowed",
    plain: "The controller let this one morning speak.",
    technical: "A per-morning decision status from the minimum-inputs gate, beside blocked and abstained.",
    must_not_be_read_as: "Not readiness, and not a score. It is one morning's permission to answer.",
  },
  {
    term: "Blocked",
    plain: "Something the model needed was not there, so it did not answer.",
    technical: "A gap in the evidence, distinguished from an abstention, which is a book that had the evidence and chose silence.",
    must_not_be_read_as: "Not a wrong call, and not a flat market.",
  },
  {
    term: "Verified",
    plain: "A receipt proves the value was in hand before the cutoff.",
    technical: "received_at_utc is recorded and sits at or before 05:00 London; a reconstructed clock does not qualify.",
    must_not_be_read_as: "Not `the fetch succeeded`. Structural acceptance is a weaker claim than verification.",
  },
]);

/** The checks this block fails on. Each one is evaluated here rather than asserted in prose. */
function buildChecks(document) {
  const period = document.period;
  const workstreams = document.workstreams;
  const blockers = document.blockers;
  const gatherer = document.gatherer;
  const execution = document.execution;
  const definition = document.definition;
  const complete = gatherer.rows.filter((row) => row.collected === "complete");

  const results = [
    {
      check: "readiness_is_measured_on_the_selected_window",
      holds:
        period.resolution.readiness_denominator === period.selected.sessions &&
        period.status_artefact.measured_on === "panel",
      note: `readiness divides by ${period.selected.sessions}; the status artefact it is read from is panel-scoped (${period.status_artefact.sessions})`,
    },
    {
      check: "the_stated_period_and_the_committed_window_agree_on_the_count",
      holds: period.stated.matches_selected_count === true,
      note: `${period.stated.start}..${period.stated.end} and ${period.selected.start}..${period.selected.end} both contain ${period.selected.sessions} weekdays`,
    },
    {
      check: "the_panel_count_is_never_relabelled",
      holds: period.panel.sessions !== period.selected.sessions && period.resolution.panel_never_relabelled === true,
      note: `${period.panel.sessions} panel mornings stay labelled as panel mornings`,
    },
    {
      check: "every_workstream_names_an_owner_and_a_next_step",
      holds: workstreams.every((row) => Boolean(row.owner) && Boolean(row.next)),
      note: `${workstreams.length} rows`,
    },
    {
      check: "every_workstream_row_is_tied_to_a_published_correction",
      holds: workstreams.every((row) => Boolean(row.answered_in) && row.check_holds === true),
      note: `${workstreams.filter((row) => row.check_holds).length}/${workstreams.length} rows find their correction and its check`,
    },
    {
      check: "every_blocker_answers_the_four_questions",
      holds: blockers.every(
        (card) =>
          Boolean(card.what_is_missing) &&
          Boolean(card.why_it_matters) &&
          Boolean(card.who) &&
          Boolean(card.next_action)
      ),
      note: `${blockers.length} cards, each with what, why, who and next`,
    },
    {
      check: "collection_is_not_counted_as_coverage",
      // A complete fetch is allowed to cover every session of its own input; what it may never do is make a
      // morning ready. The invariant is that the morning count stays below the session count while a fetch is
      // complete, so the two can never be read as one figure.
      holds: complete.length === 0 || gatherer.ready_mornings < gatherer.denominator,
      note:
        `${complete.map((row) => `${row.input} ${row.collected} at ${row.eligible_in_window}/${row.sessions_in_window} cells`).join("; ") || "no input reports complete"}` +
        `; ${gatherer.ready_mornings} of ${gatherer.denominator} mornings ready`,
    },
    {
      check: "the_recorded_path_and_the_synthetic_path_are_labelled_apart",
      holds:
        execution.recorded.synthetic === false &&
        execution.recorded.counts_as_evidence === true &&
        Boolean(execution.synthetic_block) &&
        execution.synthetic_block.synthetic === true &&
        execution.synthetic_block.counts_as_evidence === false,
      note: `recorded ${execution.recorded.decision ? execution.recorded.decision.status : "absent"} vs synthetic ${execution.synthetic_block ? execution.synthetic_block.call.status : "absent"}`,
    },
    {
      check: "the_synthetic_run_reaches_a_recorded_result",
      holds: Boolean(
        execution.synthetic_block &&
          execution.synthetic_block.call &&
          execution.synthetic_block.call.status === "allowed" &&
          Object.keys(execution.synthetic_block.results || {}).length > 0
      ),
      note: execution.synthetic_block
        ? `${Object.keys(execution.synthetic_block.results || {}).length} market results, ${execution.synthetic_block.tally ? execution.synthetic_block.tally.scored : 0} scored`
        : "no synthetic run",
    },
    {
      check: "the_definition_separates_rules_from_collection",
      holds: definition.executable.length > 0 && definition.spec_ready.length > 0 && Boolean(definition.reconciliation_note),
      note: `${definition.executable.length} executable rules, ${definition.unresolved.length} unresolved contract rows, ${definition.spec_ready.length} specifications ready for review`,
    },
  ];

  return { results, ok: results.every((result) => result.holds === true) };
}

/**
 * Assemble the block.
 *
 * The context is passed in rather than read here, so a test can hand in the same artefacts the screen builder
 * uses and check the result without touching the disk.
 */
function buildInputPath({ run, window, status, contract, book, rules, reconciliation, decision }) {
  const period = buildPeriod({ window, run, status });
  const counts = buildInputCounts({ status, window });
  const document = {
    label: "Input path",
    research_only: true,
    // Anchored to the committed window, never to the reconciliation's build clock: a timestamp that changes on
    // every rebuild would make the screen irreproducible without saying anything a reader can use.
    as_of: (window && window.as_of) || ((run && run.run && run.run.generated_at) || null),
    purpose:
      "One page for the eight corrections: which period each count belongs to, which workstreams are done, what each blocker is, who acts next, and how execution is shown apart from readiness.",
    period,
    workstreams: buildWorkstreams({ period, reconciliation }),
    blockers: buildBlockers({ contract, reconciliation, period, counts }),
    gatherer: buildGatherer({ status, reconciliation, counts, period }),
    execution: buildExecution({ run, decision, reconciliation }),
    definition: buildDefinition({ book, rules, contract, reconciliation }),
    vocabulary: VOCABULARY,
    sources: [
      "data/usd-layer1-inputs/window-v1.json",
      "data/usd-layer1-inputs/contract-v1.json",
      "data/usd-layer1-backtester/input-status-v1.json",
      "data/usd-layer1-backtester/input-reconciliation-v1.json",
      "data/usd-layer1-backtester/decision-2024-01-03-challenger.json",
      "config/usd_l1_factor_rulebook_v1.json",
      "config/usd_l1_decision_rules_v1.json",
    ],
  };
  document.checks = buildChecks(document);
  return document;
}

module.exports = {
  buildInputPath,
  buildPeriod,
  buildWorkstreams,
  buildBlockers,
  buildGatherer,
  buildExecution,
  buildDefinition,
  buildInputCounts,
  buildChecks,
  weekdaysBetween,
  WORKSTREAM_SPECS,
  STATED_PERIOD,
  FIXTURE_ADAPTER,
  VOCABULARY,
};










