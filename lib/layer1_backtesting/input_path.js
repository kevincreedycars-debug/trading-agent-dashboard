/**
 * The input path: what the workflow is waiting on, in plain English.
 *
 * The reconciliation artefact answers eight questions for a reader who already knows the vocabulary. This module
 * turns the same evidence into what an operator needs: one page that says which period each count belongs to,
 * which workstreams are done and to what standard, what each blocker actually is, who acts next, which producer
 * reports progress, how a backtest is defined as executed, and which decisions are still the owner's.
 *
 * The rules this file exists to keep:
 *
 * 1. The requested period is the reporting period. It is 1 December 2024 to 30 November 2026, it is measured on
 *    every eligible session of those dates, and it does not move because outcomes or observations are missing. The
 *    October-ending window is published as an available-data preview with its own label.
 * 2. Collecting an input is not covering it. A gatherer that reports `complete 725/725` proves the fetch worked.
 *    Coverage needs the input fresh, clocked and identified at 05:00 on the reporting period, which is a
 *    different count with a different denominator.
 * 3. A historical backtest is executed when it has a run id, model and dataset versions, a controller output and
 *    saved results. A broker receipt belongs to live trading and never gates a historical run.
 * 4. Historical availability is not collection time. A timestamp recorded today cannot prove a value was public
 *    before 05:00 on a historical morning, and a receipt is required only for the sealed live replay lane.
 * 5. Progress must name its producer. The dedicated data gatherer and the older H1 acquisition pipeline are
 *    different agents with different periods, datasets and input names, and they are reconciled before they are
 *    presented as one collection status.
 *
 * Everything is derived from committed artefacts plus one live controller run, so the page cannot drift from the
 * repository. Research only.
 */
"use strict";

const controller = require("../../backtester/lib/usd_layer1_backtester/backtest_controller");
const acquire = require("./h1_acquire");
const { sha256, stableStringify } = require("./engine");

/** The dates as stated by the owner, kept here so the reconciliation can be checked rather than asserted. */
const STATED_PERIOD = Object.freeze({ start: "2024-12-01", end: "2026-11-30" });

/** The four completion labels. Every component on this page is marked with exactly one of them. */
const COMPLETION_LABELS = Object.freeze([
  {
    id: "implemented",
    label: "Implemented",
    meaning: "the code exists, runs, and its own checks pass on committed inputs",
    must_not_be_read_as: "not 'the data is there', and not 'it produced a result'",
  },
  {
    id: "demonstrated_with_synthetic_data",
    label: "Demonstrated with synthetic data",
    meaning: "the path ran end to end on a labelled fixture, proving the plumbing and nothing about skill",
    must_not_be_read_as: "not evidence, not coverage and not a performance figure",
  },
  {
    id: "connected_to_real_data",
    label: "Connected to real data",
    meaning: "the component consumed committed real observations and produced a reproducible output",
    must_not_be_read_as: "not verification that the data was available at 05:00 on the day",
  },
  {
    id: "verified_historically",
    label: "Verified historically",
    meaning: "a real historical morning passed every identity, lookback, clock and availability check at 05:00",
    must_not_be_read_as: "not a claim about accuracy; no morning has reached this state yet",
  },
]);

const COMPLETION_IDS = COMPLETION_LABELS.map((entry) => entry.id);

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
 * Three quantities are named here and never mixed: the requested period (the owner's dates), the available-data
 * preview (the dates whose outcomes are committed), and the research panel (the replay record). The requested
 * period is the denominator; the preview is a labelled convenience; the panel is a cross-check.
 */
function buildPeriod({ window, run, status }) {
  const declared = (window && window.window) || {};
  const preview = (window && window.available_data_preview) || {};
  const outcomes = (window && window.outcome_coverage) || {};
  const statusWindow = (status && status.window) || {};
  const statusScope = (status && status.scope) || {};
  const totals = (status && status.totals) || {};

  const requested = {
    label: "Requested period",
    start: declared.start || STATED_PERIOD.start,
    end: declared.end || STATED_PERIOD.end,
    first_session: declared.first_session || null,
    last_session: declared.last_session || null,
    sessions: declared.session_count || null,
    calendar_days: declared.calendar_days || null,
    mode: declared.period_mode || null,
    basis: declared.basis || null,
    eligibility_rule: declared.eligibility_rule || null,
    authority: declared.period_authority || null,
    source: "data/usd-layer1-inputs/window-v1.json",
    role: "the period every readiness share on this page is measured on",
  };

  const available = {
    label: preview.label || "Available-data preview",
    start: preview.start || null,
    end: preview.end || null,
    sessions: preview.session_count || null,
    all_sessions_have_an_outcome: preview.all_sessions_have_an_outcome === true,
    basis: preview.basis || null,
    role: preview.role || "a preview, never the period",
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
  const coverage = {
    label: "Measured on the requested period",
    measured_on: statusScope.measured_on || "the requested period",
    start: statusWindow.start || null,
    end: statusWindow.end || null,
    sessions: statusWindow.session_count || null,
    ready: totals.ready === undefined ? null : totals.ready,
    blocked: totals.blocked === undefined ? null : totals.blocked,
    matches_requested: (statusWindow.session_count || null) === requested.sessions,
    start_snapped: statusWindow.start_snapped === true,
    shortfall_days: statusWindow.shortfall_days === undefined ? null : statusWindow.shortfall_days,
    artefact: "data/usd-layer1-backtester/input-status-v1.json",
    role: "the only readiness figure on the page",
  };

  const outcomeGap = {
    last_committed_session: outcomes.last_committed_session || null,
    sessions_with_outcome: outcomes.sessions_with_outcome === undefined ? null : outcomes.sessions_with_outcome,
    sessions_without_outcome: outcomes.sessions_without_outcome === undefined ? null : outcomes.sessions_without_outcome,
    first_session_without_outcome: outcomes.first_session_without_outcome || null,
    last_session_without_outcome: outcomes.last_session_without_outcome || null,
    task: outcomes.task || null,
    counts_as: "a collection task, not a reason to move a requested date",
  };

  return {
    requested,
    available,
    panel,
    coverage,
    outcome_gap: outcomeGap,
    states: {
      requested_sessions: statedSessions,
      measured_sessions: coverage.sessions,
      preview_sessions: available.sessions,
      panel_sessions: panel.sessions,
    },
    resolution: {
      verdict:
        "One requested period, one readiness denominator, one preview with its own label, and the missing outcomes " +
        "published as a collection task rather than as a shorter period.",
      readiness_denominator: requested.sessions,
      period_moved: false,
      preview_is_not_the_period: true,
      panel_never_relabelled: true,
      figures: [
        {
          figure: "readiness, coverage and the blocker partition",
          denominator: requested.sessions,
          period: `${requested.start}..${requested.end}`,
          reason: "a readiness claim is a claim about the requested period",
        },
        {
          figure: "the validator control",
          denominator: available.sessions,
          period: `${available.start}..${available.end}`,
          reason: "it runs where outcomes and evidence exist today, and it is labelled as a preview",
        },
        {
          figure: "controller parity, engine replay and the recorded decision chain",
          denominator: panel.sessions,
          period: `${panel.start}..${panel.end}`,
          reason: "these reproduce the stored panel, so they are panel-scoped by construction",
        },
      ],
    },
    explanation: [
      `The requested period is ${requested.start} to ${requested.end}: ${requested.sessions} eligible weekday sessions over ${requested.calendar_days} calendar days, first session ${requested.first_session} and last session ${requested.last_session}.`,
      `That count is arithmetic, not a preference: ${statedSessions} weekdays lie between the two requested dates, and no holiday exclusion is applied because the declared session contract applies none.`,
      `${outcomeGap.sessions_without_outcome} of those sessions have no committed outcome yet, because the committed panel stops at ${outcomeGap.last_committed_session}. Those dates stay in the period and are named as a collection task; they are not a reason to shorten the window.`,
      `The ${available.start}..${available.end} window (${available.sessions} sessions) is still published under the label "${available.label}", because every date in it has an outcome. It is not the reporting period and no readiness figure divides by it.`,
      `The 725 is the research panel, ${panel.start} to ${panel.end}. It is a replay record: the engine and the controller reproduce stored decisions against it.`,
      `So readiness divides by ${requested.sessions}, the preview and the panel each carry their own label, and the outcome gap has its own name.`,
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
    completion: "implemented",
    proves: "The interface, the controller connection and execution are published as three components, each with its own evidence and its own list of what that evidence does not show.",
    does_not_prove: "That any component has a full-input morning behind it.",
    next:
      "Hold execution to the backtest definition — run id, model and dataset versions, controller output and saved results — and leave the broker receipt to the live component, where it belongs.",
    blocker: null,
  },
  {
    id: "WS2",
    correction: "demonstration_counts",
    title: "Publish demonstration counts that cannot be added to coverage",
    owner: "Reporting & screen",
    owner_basis: "scripts/build_input_reconciliation.js#buildDemonstrations",
    status: "done",
    completion: "implemented",
    proves: "Every demonstration carries its own denominator and a flag saying it is not coverage.",
    does_not_prove: "That the demonstrations add up to anything: they are deliberately not additive.",
    next: "Keep the preview labelled on the page, so no reader has to infer which period a count belongs to.",
    blocker: null,
  },
  {
    id: "WS3",
    correction: "blocker_partition",
    title: "Partition the requested period by blocker signature",
    owner: "Reporting & screen",
    owner_basis: "scripts/build_input_reconciliation.js#buildDemonstrations",
    status: "done",
    completion: "implemented",
    proves: "Every morning of the requested period gets exactly one signature naming the inputs that blocked it, and the signatures sum to the period.",
    does_not_prove: "That the signatures are small: the partition describes the gap, it does not close it.",
    next: "Re-partition automatically whenever the period or the contract changes, so the shares cannot drift from the artefact.",
    blocker: null,
  },
  {
    id: "WS4",
    correction: "status_vocabularies",
    title: "Keep every status vocabulary in its own words",
    owner: "Reporting & screen",
    owner_basis: "scripts/build_input_reconciliation.js#buildStatusInventory",
    status: "done",
    completion: "implemented",
    proves: "Six status words and four completion labels, each with what it means and what it must not be read as.",
    does_not_prove: "That a reader will respect them; that is why each is printed beside the figure it governs.",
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
    completion: "implemented",
    proves: "The gap is enumerated: 25 factor rows, 18 with an input and 7 without, 17 series, and three decisions written out with options, a recommendation and an authority trace.",
    does_not_prove: "That any of the three is decided. Two are the owner's and one is a versioned rule change.",
    next:
      "Take the three briefs on this page to the owner: the headline contract (U1), the calendar vintage rule (U6), and the input-less rows.",
    blocker:
      "Three specification decisions are open, and until the first is taken the headline denominator is unnamed — although this page measures on the H1 contract and says so.",
  },
  {
    id: "WS6",
    correction: "progress_contract",
    title: "Enforce gatherer progress instead of describing it",
    owner: "Data collection",
    owner_basis: "lib/layer1_backtesting/h1_progress.js",
    status: "in_progress",
    completion: "demonstrated_with_synthetic_data",
    proves: "The contract refuses an illegal move: planned cannot jump to complete, a partial cannot sit at the window's edge, and a partial cannot omit its counts.",
    does_not_prove:
      "That the dedicated gatherer ever published progress: it has recorded no run, handwritten or scheduled, so this contract has only been exercised on a synthetic demonstration.",
    next:
      "Publish the same contract from the gatherer's first real run. A manual trigger is enough; a recurring schedule is not a prerequisite.",
    blocker:
      "The dedicated data gatherer has no run to report from. Its DGS2 component is built and fixture-tested, and zero session packages exist.",
  },
  {
    id: "WS7",
    correction: "handoff",
    title: "Record the handoff to a decision",
    owner: "Backtest controller",
    owner_basis: "data/usd-layer1-backtester/decision-2024-01-03-challenger.json",
    status: "done",
    completion: "connected_to_real_data",
    proves: "A real committed morning was selected, validated, handed to the model, refused by the minimum-inputs gate, and written to disk with the missing inputs named.",
    does_not_prove: "That the model can speak on a full-input morning: no such morning exists.",
    next: "Re-run the handoff on the first morning that carries every input.",
    blocker: "No morning in the requested period carries every input, so the full-set path cannot be recorded yet.",
  },
  {
    id: "WS8",
    correction: "execution_claim",
    title: "Prove execution separately from readiness",
    owner: "Backtest controller",
    owner_basis: "backtester/lib/usd_layer1_backtester/backtest_controller.js#runBacktest",
    status: "done",
    completion: "demonstrated_with_synthetic_data",
    proves:
      "The controller accepts a run, resolves a model, validates the session, produces a call, prices the markets, scores the outcomes and returns a reproducible output with its own run id.",
    does_not_prove:
      "The intended model's historical performance, or that any broker execution happened: the model here is a labelled synthetic constant and the run places no order.",
    next: "Replace the synthetic fixture with a recorded run once one full morning exists; until then the label stays synthetic.",
    blocker: null,
  },
]);

/** Each row's plain explanation, kept apart from the spec so a status change never rewrites the prose. */
const WORKSTREAM_PLAIN = Object.freeze({
  WS1: "The interface, the controller connection and execution are three different things. Two exist and one does not, and the page used to let a reader assume all three were finished.",
  WS2: "A count from a one-input control run, or from the preview dates, is a demonstration. Coverage is one number with one denominator and it only moves when a full morning becomes ready.",
  WS3: "Every morning of the requested period gets exactly one signature naming the inputs that blocked it, so the signatures add up to the period and the largest blocker can be read straight off the table.",
  WS4: "Eligible, ready, allowed, complete and verified are five different words that were being used as if they were one. Each now says what it means and what it must not be read as, and every component carries one of four completion labels.",
  WS5: "The definition asks for 25 factor rows and 17 series; the gatherer has built one series. The difference is a named gap with three decisions behind it, not a percentage.",
  WS6: "A fetch reports planned, fetching, partial, complete, missing, blocked or failed, and the module refuses moves that would hide a failure or let a partial count as coverage. It has not yet been run against the real gatherer.",
  WS7: "Five steps from model selection to a saved decision, each reproducible. The recorded morning ends in NO_CALL because eight inputs were missing: that is the missing-input path working.",
  WS8: "Readiness is a data question and execution is a plumbing question. A synthetic fixture goes through model selection, the controller, four market results and an outcome with no claim about the model's skill and no order anywhere.",
});

function buildWorkstreams({ period, reconciliation }) {
  const demo = (reconciliation && reconciliation.demonstrations) || {};
  const results = (reconciliation && reconciliation.checks && reconciliation.checks.results) || [];
  const corrections = new Map(((reconciliation && reconciliation.corrections) || []).map((entry) => [entry.id, entry]));
  const signatures = demo.blocker_signatures || {};
  const labels = new Map(COMPLETION_LABELS.map((entry) => [entry.id, entry]));

  return WORKSTREAM_SPECS.map((spec) => {
    const correction = corrections.get(spec.correction) || null;
    const check = correction ? results.find((result) => result.check === correction.check) || null : null;
    const completion = labels.get(spec.completion);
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
      completion: spec.completion,
      completion_label: completion ? completion.label : spec.completion,
      completion_meaning: completion ? completion.meaning : null,
      proves: spec.proves || null,
      does_not_prove: spec.does_not_prove || null,
      next: spec.next,
      blocker: spec.blocker,
      detail:
        spec.id === "WS3" && signatures.sessions
          ? `${signatures.profiles} signatures covering ${signatures.sessions} mornings against the ${period.requested.sessions}-session requested period`
          : null,
      answered_in: correction ? correction.answered_in : null,
      check: correction ? correction.check : null,
      check_holds: check ? check.holds === true : false,
    };
  });
}

/**
 * Eligibility as the status artefact measured it, on the requested period.
 *
 * `input-status-v1.json` now evaluates the requested period directly, so no re-filtering happens here: the counts
 * are read from the artefact that owns them, and the panel-scoped reconciliation is carried beside them rather
 * than substituted for them.
 */
function buildInputCounts({ status }) {
  const rows = (status && status.dates) || [];
  const byInput = new Map();
  for (const input of (status && status.inputs) || []) {
    byInput.set(input.key, {
      eligible: input.eligible,
      blocked: input.blocked,
      sessions: input.sessions,
      code: input.code,
      without_record: input.blocked,
    });
  }
  const panel = (status && status.panel_scope) || {};
  return {
    sessions: rows.length,
    measured_on: ((status && status.scope) || {}).measured_on || "the requested period",
    ready: rows.filter((row) => row.ready === true).length,
    byInput,
    panel_sessions: panel.sessions || null,
    panel_ready: panel.ready === undefined ? null : panel.ready,
    without_outcome: ((status && status.outcome_coverage) || {}).sessions_without_outcome || 0,
  };
}

/**
 * The blockers, one card each.
 *
 * Every card answers the same four questions in the same order: what is missing, why it matters, who acts, and
 * what the next action is. The technical pointer is carried alongside rather than instead, so a reader who wants
 * the vocabulary can open it and a reader who does not is never forced through it.
 */
function buildBlockers({ contract, reconciliation, period, counts, gold }) {
  const definition = (reconciliation && reconciliation.definition_gap) || {};
  const gap = definition.definition || {};
  const unresolved = (contract && contract.unresolved) || [];
  const denominator = period.requested.sessions || counts.sessions;
  const goldBlocked = acquire.SOURCES.gold.blocked;
  const calendarBlocked = acquire.SOURCES.calendar.blocked;
  const goldCount = counts.byInput.get("gold") || { eligible: 0, blocked: denominator };
  const calendarCount = counts.byInput.get("calendar") || { eligible: 0, blocked: denominator };
  const vix = counts.byInput.get("vix") || { eligible: 0, blocked: denominator };
  const goldOptions = (gold && gold.options) || [];
  const goldSeries = (gold && gold.required_series) || [];

  return [
    {
      id: "gold_two_instruments",
      title: "Gold is two instruments, and only one of them needs a licence",
      severity: "blocking",
      status: goldCount.eligible > 0 ? "resolved_by_owner_decision" : "open",
      what_is_missing:
        goldCount.eligible > 0
          ? `Bound by the owner's decision. The H1 gold input reads the approved OANDA XAU/USD proxy under amendment H1-A03 and carries a value on ${goldCount.eligible} of ${denominator} sessions; the ${goldCount.blocked} blocked mornings are venue closures with no 05:00 bar, and nothing is borrowed from a neighbouring hour. The LBMA PM auction is still unheld and no licence was bought.`
          : `The H1 gold input has no value on ${goldCount.blocked} of ${denominator} sessions: no LBMA PM auction record exists and no bundle was imported.`,
      why_it_matters:
        "Treating the two as one series turned a technical acquisition into a purchase. The book's three gold rows need the tape, which costs nothing beyond re-acquiring it; the H1 input needs the LBMA PM auction, which the publisher states requires an IBA licence. Neither substitutes for the other, and a 403 on one host is not evidence about the other.",
      who: "Owner, for the H1 licence spend and any instrument change; data collection, for the book's tape",
      next_action:
        "Price the IBA route with a written quote and a five-session sample, and re-acquire the OANDA XAU/USD tape for the book's rows in parallel. Do not substitute COMEX futures or a spot index without an explicit, versioned specification change.",
      evidence:
        "LBMA: \"A licence from IBA is required in order to obtain, use or redistribute real-time or historical benchmark data\". ICE: the settings are \"available under licence from IBA\". FRED removed the IBA gold series on 2022-01-31, so the free route cannot reach 2024-2026. The 403 is a second, separate fact about one host.",
      technical: {
        code: goldBlocked.code,
        source: "lib/layer1_backtesting/h1_acquire.js#SOURCES.gold.blocked",
        series: goldSeries.map((entry) => ({ input: entry.input, series: entry.series, instrument: entry.instrument })),
        does_a_403_prove_a_licence_is_needed: false,
        options: goldOptions.map((option) => ({
          id: option.id,
          what: option.what,
          cost: option.cost,
          spec_change: option.spec_change,
          verdict: option.verdict,
        })),
        cost_status: "ACCESS/COST UNCONFIRMED: no public price, so the next step is a quote, not a purchase",
      },
    },
    {
      id: "calendar_vintage",
      title: "The calendar is judged on the wrong clock",
      severity: "blocking",
      status: "open",
      what_is_missing: `A calendar value that survives the audit: ${calendarCount.eligible} of ${denominator} sessions have one. The rule measures how old the observation is, and a release schedule is published weeks before the days it describes, so a correct calendar always fails.`,
      why_it_matters:
        "The question the cutoff asks is what the schedule said at 05:00, not when a row was recorded. A dated capture of the official schedule page proves what it displayed before the cutoff; the official release archive proves the event happened and when. A current calendar page proves neither, because it shows the final dates after every reschedule.",
      who: "Model definition, as a versioned rule change; data collection, for the dated captures",
      next_action:
        "Replace the age rung for a schedule input with a vintage rung: the schedule must have been published, and its text captured, at or before the cutoff, and it must describe the window being read. Then collect the captures. FOMC statements are archived; BLS and BEA schedules are not.",
      evidence:
        "The gatherer's calendar sample proves the distinction on three real events: BLS Employment Situation September 2013 (captured 2013-08-31 saying 4 October, changed by 2013-10-18 to 22 October, release archived 2013-10-22), BEA Personal Income November 2023 (captured 2023-12-05, released 2023-12-22), and FOMC January 2024 (calendar captured 2024-01-02, statement released 2024-01-31).",
      technical: {
        code: calendarBlocked.code,
        source: "lib/layer1_backtesting/h1_acquire.js#SOURCES.calendar.blocked",
        series: acquire.SOURCES.calendar.series,
        rule_today: "freshness measured on the observation clock",
        rule_proposed: "published, and captured, at or before the cutoff, describing the window being read",
        evidence_path:
          "data-gatherer acquisition/samples/calendar-vintage-evidence.json (sha256 50ae1551…), listed in data/usd-layer1-inputs/gatherer-assignment-v1.json#documents",
      },
    },
    {
      id: "evidence_lanes",
      title: "A receipt collected today cannot prove a historical morning",
      severity: "informational",
      status: "explained",
      what_is_missing:
        "Nothing, for historical reconstruction. The sealed live replay lane is the one without receipts, and it is empty by construction: no fetch ran before those cutoffs.",
      why_it_matters:
        "A receipt recorded during backfill or repair is a timestamp our collector wrote years late. Requiring one for a historical morning would make the past unprovable, and back-dating one would be a fabricated receipt. The two lanes answer different questions and must not share a gate.",
      who: "Reporting, to keep the lanes apart; data collection, for the sealed lane only",
      next_action:
        "Keep `received_at_utc` null on every backfilled row and fill it only where a real fetch recorded it. Prove a historical morning with `published_at_utc` at or before the cutoff plus the original operands, and say UNKNOWN where no receipt exists.",
      evidence:
        "The H1 evidence policy states it directly: the receipt is nullable, `observed <= published <= cutoff` is the historical test, and the sealed lane additionally needs `published <= received <= cutoff` with a real receipt. A publication timestamp is not a receipt.",
      technical: {
        code: "receipt_lane_only",
        source: "docs/research/usd-session/h1/EVIDENCE_POLICY.md",
        historical_lane: { receipt: "nullable", proof: "published_at_utc at or before the cutoff, with original operands" },
        sealed_lane: { receipt: "required", proof: "published <= received <= cutoff, recorded at fetch time" },
        a_receipt_from_backfill: "cannot be used as evidence of historical availability",
      },
    },
    {
      id: "definition_gap",
      title: "Three decisions, not twelve mysteries",
      severity: "blocking",
      status: "open",
      what_is_missing: `${gap.factors ? gap.factors.without_inputs : "—"} of ${gap.factors ? gap.factors.declared : "—"} declared factor rows have no input at all, the headline contract is unnamed (U1), and the calendar rule needs a version (U6). ${unresolved.length} contract rows are open; the rest are ordinary collection work.`,
      why_it_matters:
        "A row with no input cannot be read by any model, so no amount of fetching closes it. Until the headline contract is named, a readiness count measures an unnamed vocabulary — this page measures the H1 contract and says so. And the six-signal minimum belongs to the frozen book, not to H1: its authority is traced below rather than assumed.",
      who: "Owner, for U1 and the input-less rows; model definition, for the calendar rule",
      next_action:
        "Decide the three briefs published below. Each carries its options, a recommendation with research behind it, what changes in the model and the data, and what remains untestable.",
      evidence: (unresolved.find((entry) => entry.id === "U1") || {}).what || null,
      technical: {
        code: "definition_gap",
        source: "data/usd-layer1-inputs/contract-v1.json#unresolved",
        unresolved_ids: unresolved.map((entry) => entry.id),
        decisions: 3,
      },
    },
    {
      id: "outcome_gap",
      title: `${period.outcome_gap.sessions_without_outcome} requested sessions have no outcome yet`,
      severity: "informational",
      status: "explained",
      what_is_missing: `No committed outcome for ${period.outcome_gap.sessions_without_outcome} session starts, ${period.outcome_gap.first_session_without_outcome} to ${period.outcome_gap.last_session_without_outcome}. The readiness of those sessions is still measured; their scoring is not.`,
      why_it_matters:
        "A session without an outcome can be checked for inputs and can be blocked, but it cannot be scored. Removing it would silently shrink the requested period to the dates that are convenient, which is exactly what the period rule forbids.",
      who: "Backtest controller, for the scoring; data collection, for the tapes the outcome needs",
      next_action:
        "Extend the outcome artefact to those dates on the same 05:00-to-05:00 session and the same flat bands. Until then the sessions stay in the denominator and are reported as awaiting an outcome.",
      evidence: "window-v1.json#outcome_coverage carries the first and last affected session and the task identity.",
      technical: {
        code: "outcome_pending",
        source: "data/usd-layer1-inputs/window-v1.json#outcome_coverage",
        last_committed_session: period.outcome_gap.last_committed_session,
        sessions_without_outcome: period.outcome_gap.sessions_without_outcome,
        task: period.outcome_gap.task,
      },
    },
    {
      id: "collection_is_not_coverage",
      title: "Collected is not covered",
      severity: "informational",
      status: "explained",
      what_is_missing: `Nothing is missing from the VIX fetch that exists: it covers ${vix.eligible} of ${denominator} sessions, and the remaining ${vix.blocked} have no record at all because the fetch stopped at the panel's last date. Yet no morning is ready, because readiness needs all nine inputs at once.`,
      why_it_matters:
        "A gatherer that reports complete, or a source that returns every session, is a statement about a fetch. Coverage is a statement about a whole morning at 05:00, and it only moves when the last blocking input arrives.",
      who: "Reporting, so the two are never printed as one figure",
      next_action:
        "Read the gatherer column as fetch progress and the readiness column as coverage; the interface keeps them in separate columns for that reason.",
      evidence: `vix is the input with the widest coverage (${vix.eligible}/${denominator}) and the mornings it reaches are still blocked by gold and the calendar.`,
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
function buildGatherer({ status, reconciliation, counts, period, gatherer }) {
  // The gatherer's execution manifest, with the older flat report as a fallback. The manifest is the current shape:
  // one run id, two execution ids, six identified packages and the per-session status.
  const runtimeEvidence = (gatherer && gatherer.runtime_evidence) || {};
  const manifest = runtimeEvidence.manifest || {};
  const runtimePackages = manifest.packages || runtimeEvidence.packages || null;
  const runtimeWorkflow = manifest.workflow || runtimeEvidence.workflow || null;
  const runtimeRunIdentity = manifest.run_identity || runtimeEvidence.run_identity || null;
  const runtimeExecutions = manifest.executions || null;
  const definition = (reconciliation && reconciliation.definition_gap) || {};
  const assigned = definition.gatherer || {};
  const perInput = new Map((assigned.per_input || []).map((entry) => [entry.input, entry]));
  const progress = ((reconciliation && reconciliation.progress_contract) || {}).demonstration || {};
  const progressByInput = new Map(((progress.summary || {}).inputs || []).map((entry) => [entry.input, entry]));
  const bundles = ((status && status.sources && status.sources.evidence) || []);
  const evidenceDir = (status && status.evidence_dir) || "data/usd-layer1-backtester/h1-v1";

  const rows = ((status && status.inputs) || []).map((input) => {
    const window = counts.byInput.get(input.key) || { eligible: 0, blocked: counts.sessions, sessions: counts.sessions };
    const gathered = perInput.get(input.key) || {};
    const run = progressByInput.get(input.key) || null;
    const source = acquire.SOURCES[input.key] || null;
    const blocked = (source && source.blocked) || null;
    const bundle = bundles.find((entry) => entry.input === input.key) || null;
    const bundlePresent = Boolean(bundle && bundle.present);
    return {
      input: input.key,
      label: input.label || input.key,
      producer: bundlePresent ? "h1_acquisition_pipeline" : "none",
      producer_detail: bundlePresent
        ? `${bundle.file} · ${bundle.records} records · sha256 ${String(bundle.sha256 || "").slice(0, 12)}…`
        : "no bundle on disk",
      collected: input.key === "gold" && window.eligible > 0 ? "complete" : run ? run.state : null,
      collected_detail:
        input.key === "gold" && window.eligible > 0
          ? `bundle on disk, ${window.eligible}/${counts.sessions} mornings eligible under H1-A03; ${window.blocked} blocked with no 05:00 bar`
          : run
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
          : "the full four-rung check on every morning of the requested period",
      source_reachable: source ? source.reachable : null,
      next_action: blocked ? blocked.next_action : null,
    };
  });

  const presented = rows.filter((row) => row.producer === "h1_acquisition_pipeline");
  const gathererProgress = (gatherer && gatherer.progress) || {};

  return {
    rule:
      "Fetch progress and model coverage are different measurements, and each fetch names the agent that ran it. A complete fetch is a statement about a series; coverage is a statement about a whole morning at 05:00, and it only moves when the last blocking input arrives.",
    denominator: counts.sessions,
    panel_denominator: counts.panel_sessions,
    ready_mornings: counts.ready,
    rows,
    observed_run: (reconciliation && reconciliation.progress_contract && reconciliation.progress_contract.observed_run) || null,
    headline: {
      vix: rows.find((row) => row.input === "vix") || null,
      gold: rows.find((row) => row.input === "gold") || null,
    },
    note: period
      ? `Collected counts are quoted against the fetch that produced them; coverage is quoted against the ${period.requested.sessions}-session requested period.`
      : null,
    provenance: {
      displayed_progress_comes_from: "the older H1 acquisition pipeline",
      displayed_progress_detail: {
        agent: "scripts/acquire_h1_evidence.js with lib/layer1_backtesting/h1_acquire.js",
        evidence_dir: evidenceDir,
        inputs_with_a_bundle: presented.length,
        inputs_expected: rows.length,
        sessions_in_its_evidence: 725,
        last_acquisition: "2026-11-20 (VIX, DGS2, DFREAL, H.10 BROAD, Bundesbank, Nasdaq QQQ) and 2026-11-24 (the OANDA hourly tapes)",
        how_to_read:
          "every per-input progress number on this page is a bundle from that pipeline, not a run of the dedicated gatherer",
      },
      it_does_not_come_from: {
        agent: (gatherer && gatherer.source_repository && gatherer.source_repository.name) || "the dedicated data gatherer",
        assignment: gatherer && gatherer.assignment ? `${gatherer.assignment.id} ${gatherer.assignment.version}` : null,
        gate: (gatherer && gatherer.assignment && gatherer.assignment.gate) || null,
        runs_recorded: gathererProgress.runs_recorded === undefined ? null : gathererProgress.runs_recorded,
        sessions_with_a_package:
          gathererProgress.sessions_with_a_package === undefined ? null : gathererProgress.sessions_with_a_package,
        why: gathererProgress.what_is_missing || null,
        runtime_reported_at: runtimeEvidence.reported_at || null,
        runtime_packages: runtimePackages ? runtimePackages.count : null,
        runtime_dataset_version: runtimePackages ? runtimePackages.dataset_version || null : null,
        runtime_executions: runtimeExecutions,
        snapshot_note: gathererProgress.snapshot_not_runtime || null,
      },
      why_this_matters:
        "Two agents with different periods, datasets and input names were being read as one collection status. Naming the producer on every row is what stops a bundle count standing in for gatherer progress.",
    },
    reconciliation: [
      {
        identity: "agent",
        gatherer:
          gatherer && gatherer.source_repository
            ? `${gatherer.source_repository.name} (${gatherer.source_repository.head_commit})`
            : null,
        this_page: "scripts/acquire_h1_evidence.js, the earlier acquisition pass",
        verdict: "different agents, both named",
      },
      {
        identity: "assignment",
        gatherer:
          gatherer && gatherer.assignment
            ? `${gatherer.assignment.id} ${gatherer.assignment.version}, gate ${gatherer.assignment.gate.status}`
            : null,
        this_page:
          "no assignment record: the H1 bundles predate the assignment and were acquired as evidence, not against a specification",
        verdict: "not comparable, and the older pass is not retro-labelled as the gatherer",
      },
      {
        identity: "dataset",
        gatherer:
          gatherer && gatherer.dataset
            ? `${gatherer.dataset.first_slice.component}, ${gatherer.dataset.status}` +
              (gatherer.runtime_evidence && gatherer.runtime_evidence.stored_dataset_versions
                ? `; runtime reports dataset versions ${gatherer.runtime_evidence.stored_dataset_versions.join("/")} stored`
                : "")
            : null,
        this_page: `${presented.length} of ${rows.length} inputs have a committed evidence bundle`,
        verdict:
          "one series against nine inputs: the gatherer's slice is 1 of the 17 series, and no gatherer dataset version is consumed by the engine",
      },
      {
        identity: "period",
        gatherer:
          gatherer && gatherer.period
            ? `${gatherer.period.start}..${gatherer.period.end}, ${gatherer.period.session_starts} session starts`
            : null,
        this_page: period ? `${period.requested.start}..${period.requested.end}, ${period.requested.sessions} session starts` : null,
        verdict:
          period && gatherer && gatherer.period && gatherer.period.session_starts === period.requested.sessions
            ? "agrees: the same 521 session starts"
            : "differs",
      },
      {
        identity: "input identity",
        gatherer:
          ((gatherer && gatherer.input_identities) || []).map((entry) => entry.gatherer_component).join(", ") || null,
        this_page:
          ((gatherer && gatherer.input_identities) || [])
            .map((entry) => `${entry.contract_series_in_this_repository} → ${entry.h1_input}`)
            .join(", ") || null,
        verdict: "one series, three names, reconciled explicitly rather than matched by string",
      },
      {
        identity: "progress",
        gatherer:
          gathererProgress.published === false
            ? `checkout snapshot: zero runs, zero packages (recorded ${(gatherer && gatherer.recorded_at) || "undated"})` +
              (runtimePackages
                ? `; runtime reports ${runtimePackages.count} stored ${runtimePackages.dataset_version} package(s), ${runtimePackages.identities_published} identified, and a ${runtimeWorkflow ? runtimeWorkflow.deployment_status : "reported"} ${runtimeWorkflow ? runtimeWorkflow.version : ""} workflow (${runtimeEvidence.reported_at})`
                : "")
            : "published",
        this_page: "per-input bundle coverage, plus a synthetic progress demonstration",
        verdict:
          "this page's progress is not the gatherer's progress, and neither the snapshot nor the runtime report is verified session coverage",
      },
    ],
    publication: {
      recurring_schedule_required:
        gathererProgress.recurring_schedule_required === undefined ? false : gathererProgress.recurring_schedule_required,
      manual_run_is_enough: gathererProgress.manual_run_is_enough || null,
      shape: gathererProgress.publication_shape || null,
      what_is_missing: gathererProgress.what_is_missing || null,
    },
    // What the gatherer reports about its own runtime, beside what this checkout records. A repository snapshot must
    // not override runtime evidence, and runtime evidence is not verified session coverage: both are printed.
    runtime: gatherer && gatherer.runtime_evidence
      ? {
          reported_at: runtimeEvidence.reported_at || null,
          reported_by: runtimeEvidence.reported_by || null,
          method: runtimeEvidence.method || null,
          manifest: runtimeEvidence.manifest || null,
          workflow: runtimeWorkflow,
          executions: runtimeExecutions,
          stored_dataset_versions: runtimeEvidence.stored_dataset_versions || [],
          packages: runtimePackages,
          run_identity: runtimeRunIdentity,
          per_session_status: runtimeEvidence.per_session_status || [],
          totals: runtimeEvidence.totals || null,
          does_not_establish: runtimeEvidence.does_not_establish || [],
          next_action: runtimeEvidence.next_action || null,
          snapshot: {
            recorded_at: (gatherer && gatherer.recorded_at) || null,
            sessions_with_a_package:
              gathererProgress.sessions_with_a_package === undefined ? null : gathererProgress.sessions_with_a_package,
            runs_recorded: gathererProgress.runs_recorded === undefined ? null : gathererProgress.runs_recorded,
            note: gathererProgress.snapshot_not_runtime || null,
          },
          precedence:
            "runtime evidence is printed beside the checkout snapshot and takes precedence for what exists now; neither is verified session coverage",
          do_not_recollect:
            "the stored packages are reused. The manifest is in hand; what is missing is coverage of the requested period, not another collection run over the six stored sessions",
        }
      : null,
    status_contract: (gatherer && gatherer.status_contract) || null,
  };
}

/**
 * Execution shown apart from readiness, and defined for a backtest rather than for a broker.
 *
 * A historical run is executed when it has a run id, the model and dataset versions it read, the controller's own
 * output and the saved results — all of which are reproducible. A broker receipt, an order id or a fill belongs to
 * live trading, which this repository does not do and does not claim; requiring one here would leave every
 * historical run permanently unexecuted for a reason that has nothing to do with the backtest.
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

/** What a historical backtest has to carry before anybody may call it executed. */
const BACKTEST_EXECUTION_FIELDS = Object.freeze([
  {
    field: "run id",
    why: "one run, one identifier, so a result can be named without pointing at a directory",
    observed: "derived from the dataset version, the model identity, the date and the validation mode",
  },
  {
    field: "model version",
    why: "a result belongs to an identified model, not to whatever code was checked out",
    observed: "the controller resolves the adapter and reports its id and identity",
  },
  {
    field: "dataset version",
    why: "the same model on a different dataset is a different run",
    observed: "the panel's run_version, schema_version and generated_at are reported by the controller",
  },
  {
    field: "controller output",
    why: "the decision record itself, digestable, so a reader can tell whether they are looking at the same run",
    observed: "sha256 over the controller's decisions array",
  },
  {
    field: "saved results",
    why: "the market results and the pooled tally are the run's product",
    observed: "sha256 over the controller's summary, plus the per-market results",
  },
]);

const BROKER_RECEIPT = Object.freeze({
  required_for_a_historical_backtest: false,
  belongs_to: "live trading",
  why:
    "a historical backtest evaluates a session that has already happened and places no order, so an order id, a fill or a broker receipt cannot be a precondition for calling it executed",
  live_execution_requires: ["order id", "broker receipt", "fill", "position"],
  live_execution_state: "absent",
  live_execution_note:
    "nothing in this repository places an order; the live lane is a separate component and is not claimed anywhere on this page",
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
    const outputDigest = sha256(stableStringify(report.decisions));
    const resultsDigest = sha256(stableStringify(report.summary));
    const runId = `run-${sha256(
      stableStringify({
        dataset: report.dataset.run_version,
        model: report.layer1.identity,
        date,
        validation_mode: report.validation_mode,
      })
    ).slice(0, 12)}`;
    const matrix = report.test_configuration.market_matrix || {};
    synthetic = {
      label: "Synthetic",
      synthetic: true,
      counts_as_evidence: false,
      date,
      run: {
        run_id: runId,
        run_id_basis: "sha256 over dataset run_version + model identity + date + validation mode, first 12 hex characters",
        controller_version: report.controller_version,
        model: { id: report.layer1.id, identity: report.layer1.identity, version: report.layer1.version },
        dataset: {
          run_version: report.dataset.run_version,
          schema_version: report.dataset.schema_version,
          generated_at: report.dataset.generated_at,
          sessions: report.dataset.sessions,
        },
        validation_mode: report.validation_mode,
        test_configuration: {
          market_matrix_id: matrix.id || null,
          market_matrix_fingerprint: matrix.fingerprint || null,
          scored_markets: report.test_configuration.scored_markets || [],
        },
        output_sha256: outputDigest,
        results_sha256: resultsDigest,
        saved: {
          decisions: report.decisions.length,
          market_results: outcome ? Object.keys(outcome.results || {}).length : 0,
          pooled: report.summary.pooled,
        },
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
      satisfies: {
        definition: "the historical backtest definition",
        run_id: true,
        model_version: true,
        dataset_version: true,
        controller_output: true,
        saved_results: true,
        broker_receipt: "not required for a historical run",
      },
      completion: "demonstrated_with_synthetic_data",
      sentence:
        "A synthetic constant model was selected, handed the same validated snapshot the recorded run used, and produced a decision, four market results and a scored outcome. The plumbing works; the number is not a result.",
    };
  }

  return {
    definition: {
      what: "A historical backtest is executed when a run carries an identity, the versions it read, its own output and its saved results. Nothing else is required, and nothing less counts.",
      fields: BACKTEST_EXECUTION_FIELDS,
      broker_receipt: BROKER_RECEIPT,
      separation:
        "Readiness asks whether the data was there. Execution asks whether a decision can be selected, validated, produced, written down and reproduced. A morning can fail the first and still prove the second, and this page shows them as two separate rows.",
    },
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
        "That the model can trade, that it read a full morning, or that any order exists. Nothing here is a performance figure, and the four outcomes that existed were not scored because no call was made.",
      completion: "connected_to_real_data",
    },
    synthetic_block: synthetic,
  };
}

/**
 * The three decisions the model definition is waiting on, written as briefs.
 *
 * Each brief states the decision, the options with their consequences, the recommended option with the research
 * behind it, what changes in the model and in the data if it is taken, and what stays untestable either way. A
 * brief that cannot name its own uncertainty is not a brief, it is a preference.
 */
function buildDecisionBriefs({ book, rules, contract }) {
  const eligibility = (rules && rules.eligibility) || {};
  const h1Model = ((contract && contract.models) || []).find((entry) => entry.role === "h1_candidate") || {};
  const bookModel = ((contract && contract.models) || []).find((entry) => entry.role === "intended_book") || {};
  const six = eligibility.min_usable_signals === undefined ? 6 : eligibility.min_usable_signals;

  return [
    {
      id: "U1-headline-contract",
      question: "Which contract is the headline readiness denominator?",
      decision:
        "Name one contract as the headline: the H1 candidate's 9 source series, or the intended book's 23 prepared fields across the same 25 rows.",
      options: [
        {
          id: "h1_headline",
          label: "H1 candidate as the headline (9 series), book published beside it",
          what: "readiness is the H1 rung ladder, evaluated morning by morning on the requested period",
          consequence:
            "the figure is falsifiable today: the ladder is implemented, the evidence bundles exist and the audit already runs. H1 remains unscored, and its decision rules do not exist yet.",
          recommended: true,
        },
        {
          id: "book_headline",
          label: "Intended book as the headline (23 prepared fields)",
          what: "readiness means every field the frozen book reads is present, fresh and identified",
          consequence:
            `it inherits the frozen ${six}-signal minimum and the 25-row weights, and it needs work the H1 contract does not: H.10 USD/JPY and USD/CHF parsers, the Nasdaq-100 index rather than the QQQ close, and 120 hourly bars for the volatility feature. The book is also CONFIG_BLOCKED as a scoring identity today.`,
        },
        {
          id: "both_no_headline",
          label: "Both counts, no headline",
          what: "publish two readiness figures and let the reader choose",
          consequence:
            "honest but unresolved: every downstream claim has to restate which contract it means, and a change in one count cannot be read as progress without checking the other.",
        },
        {
          id: "union_of_series",
          label: "Union of the 17 underlying series",
          what: "one collection denominator over every series either contract could read",
          consequence:
            "it measures collection, never readiness: a morning can be most of the way through the union and still unreadable by either model, which is the collision this page exists to prevent.",
        },
      ],
      recommendation: {
        option: "h1_headline",
        why:
          "it is the only contract with an implemented ladder, committed evidence and a published audit, so naming it makes today's readiness figure checkable rather than aspirational; the book stays visible beside it as a second, separately labelled count.",
        research: [
          "the two vocabularies are not nested: 23 prepared fields against 9 source series over the same 25 rows (`contract-v1.json#models`)",
          "they disagree on individual rows: the book reads `fx.usd-session-momentum` from the EUR/USD tape while the H1 package names the ICE fixing for the same row",
          "the H1 ladder is already evaluated morning by morning (`input-status-v1.json`), with seven named rungs and no gap fill",
          "the gatherer's rule is one requirement, one testable need, so pooling two contracts into one denominator is the move it forbids",
        ],
      },
      changes_in_the_model: [
        `no rulebook change: ${bookModel.version || "the book"} stays frozen and H1 stays a hypothesis`,
        "H1 still needs its own decision rules before it may produce a call; its package declares none",
        `the ${six}-signal minimum is not imported into H1: it belongs to the book's rulebook version`,
      ],
      changes_in_the_data: [
        "the 9 H1 series become the headline requirement set, with gold and the calendar as the two open ones",
        "the book's 23 fields are collected as a second, additive requirement, not merged into the first",
      ],
      remains_untestable: [
        "which contract the owner actually intends to run",
        "whether H1's 25 hypotheses are sound: naming a contract does not test them",
        "any accuracy statement: 0 of 521 mornings is ready, so nothing is scored",
      ],
    },
    {
      id: "U6-calendar-vintage",
      question: "How is a release schedule proved to have been known by 05:00?",
      decision:
        "Choose the evidence rule for the calendar input's freshness: keep the observation-age bound, adopt a vintage rule, accept the release archive alone, or drop the input.",
      options: [
        {
          id: "age",
          label: "Keep the observation-age bound",
          what: "the calendar must be no older than a fixed number of hours at the cutoff",
          consequence:
            "every morning stays blocked, because a schedule published weeks ahead is older than any useful bound on the day it describes. No fetch can fix it, which is why 0 of 521 sessions carry a calendar value.",
        },
        {
          id: "vintage",
          label: "Vintage: published, and captured, at or before the cutoff",
          what: "a dated capture of the official schedule page proves what it displayed before the cutoff; the row is eligible when that capture exists and describes the window",
          consequence:
            "makes the input measurable where captures exist and unmeasurable where they do not, which is honest but partial. Needs a versioned rule change, with no threshold relaxed.",
          recommended: true,
        },
        {
          id: "release_only",
          label: "Release archive alone",
          what: "an official release page proves the event occurred and when it was published",
          consequence:
            "proves occurrence, not prior knowledge: a rescheduled release looks identical after the fact, so this cannot carry the freshness rung by itself.",
        },
        {
          id: "drop",
          label: "Drop the calendar input",
          what: "remove the two calendar factor rows from the model",
          consequence:
            "changes the model rather than the data: a rulebook version bump, and the calendar-window rows lose their only input.",
        },
      ],
      recommendation: {
        option: "vintage",
        why:
          "it is the only option that answers the question the cutoff actually asks — what the schedule said at 05:00 — and the gatherer has already shown that the evidence can exist, with dated captures of three real schedules.",
        research: [
          "BLS Employment Situation, September 2013: the schedule was captured on 2013-08-31 saying 4 October, still said 4 October two days after that date, was captured changed to 22 October on 2013-10-18, and the release archive is dated 2013-10-22. A current page shows only the final date.",
          "BEA Personal Income and Outlays, November 2023: captured 2023-12-05 for a 22 December release; the release page states 'EMBARGOED UNTIL RELEASE AT 8:30 a.m. EST, Friday, December 22, 2023'.",
          "FOMC, January 2024: calendar captured 2024-01-02 showing 30-31 January marked tentative; the statement was released 2024-01-31 at 2:00 p.m. EST.",
          "the gatherer's rule: separate a publisher's current release schedule from historical availability, and never treat one matching observation as full-history equivalence",
        ],
      },
      changes_in_the_model: [
        "the freshness rung for a schedule input becomes `schedule_known_by_cutoff`, evaluated on a capture time rather than an observation age",
        "the required release types and their equivalences stay as declared; no threshold, sign or weight changes",
        "the change is versioned, and a morning without a capture stays blocked rather than being bridged",
      ],
      changes_in_the_data: [
        "a dated capture set per event family across the requested period, recording the capture time and the page's last-modified value",
        "the official release archive kept alongside it as occurrence evidence",
        "FOMC statements are already archived; BLS and BEA schedules are not, and archive coverage is the binding limit",
      ],
      remains_untestable: [
        "full 521-morning coverage: archive captures are not continuous",
        "whether every reschedule inside the period was captured",
        "the importance classification of each release, which the rule still needs as an input",
      ],
    },
    {
      id: "input-less-rows",
      question: "Which factor rows are deliberately unmeasurable, and what happens to the rest?",
      decision:
        "Declare the disposition of the rows that name no model field: keep them declared and unmeasurable, remove them from the model, substitute a proxy, or supply the missing source.",
      options: [
        {
          id: "declare_unmeasurable",
          label: "Keep them declared and unmeasurable",
          what: "the rows stay in the count, are never voted, and are never counted as covered",
          consequence:
            "the model does not change and the denominator stays honest: the rows are visible as a known limit rather than a silent deletion. The cost is that the factor count still includes rows no fetch can satisfy.",
          recommended: true,
        },
        {
          id: "remove_rows",
          label: "Remove them from the model",
          what: "delete the rows and renormalise the remaining weights",
          consequence:
            "a new rulebook version, new weights, a full panel re-run and a name change: the '25-factor' book stops being 25 rows. That is a model change the owner must authorise, not a data task.",
        },
        {
          id: "proxy_substitute",
          label: "Substitute a proxy",
          what: "stand in a related series for the missing input",
          consequence:
            "refused by both evidence policies: a proxy substitution is exactly what the H1 policy and the gatherer's safeguards forbid, and it silently changes what the factor measures.",
        },
        {
          id: "supply_source",
          label: "Supply the missing source",
          what: "find a first-print archive that reaches 05:00 for the surprise rows",
          consequence:
            "the only path that makes them measurable. U7 records that no such source is known today, so this is research with an unknown end date, not a purchase.",
        },
      ],
      recommendation: {
        option: "declare_unmeasurable",
        why:
          "it is the only option that changes nothing unapproved: the rows already carry their state, the frozen book stays frozen and no weight moves. Supplying the source stays open in parallel.",
        research: [
          "the contract names the state of every row: 2 excluded, 2 unmeasurable, the rest collectable or blocked (`contract-v1.json#factors`)",
          "a row that names no input cannot be read by any model, so it can be neither scored nor closed by collection",
          "removing rows changes the weight denominator, and the book was frozen on its current weights",
          "the gatherer's rule is explicit: a missing value stays missing and the affected row is marked invalid rather than filled",
        ],
      },
      changes_in_the_model: [
        "none under the recommended option: the rows keep their declared state and their votes stay absent",
        "under removal: the rulebook version, the weights, the panel and the book's name all change together",
      ],
      changes_in_the_data: [
        "none under the recommended option",
        "under `supply_source`: a first-print surprise archive with publication clocks that reach 05:00, per event family",
      ],
      remains_untestable: [
        "whether the hypotheses that read those rows would have added anything",
        "whether a first-print archive exists at all for the required families",
        "any accuracy claim: no scored morning exists yet",
      ],
    },
  ];
}

/**
 * The model definition, kept apart from collection.
 *
 * Which rules actually run, which rows are still undecided, what the three open decisions are, and where the
 * authority for each live threshold comes from. A rule counts as executable only when a module reads it on a real
 * morning, so naming a file here is a claim that can be checked by opening that file.
 */
function buildDefinition({ book, rules, contract, reconciliation }) {
  const rows = (book && book.rows) || [];
  const h1Model = ((contract && contract.models) || []).find((entry) => entry.role === "h1_candidate") || {};
  const bookModel = ((contract && contract.models) || []).find((entry) => entry.role === "intended_book") || {};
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
    ],
    decisions: buildDecisionBriefs({ book, rules, contract }),
    authority: {
      six_signal_minimum: {
        value: eligibility.min_usable_signals === undefined ? null : eligibility.min_usable_signals,
        declared_in: "config/usd_l1_decision_rules_v1.json#eligibility.min_usable_signals",
        version: (rules && rules.version) || null,
        status: (rules && rules.status) || null,
        frozen_on: (rules && rules.frozen_on) || null,
        quote:
          "Six is RG-8's frozen minimum, carried unchanged. Four families is the smallest count at which a family-balanced vote can still disagree with itself.",
        applies_to: [bookModel.key || "usd_candidate_25f_v1"],
        applies_to_h1: false,
        why_not_h1:
          `the H1 package declares decision_rules ${h1Model.decision_rules === null ? "as null" : JSON.stringify(h1Model.decision_rules)}: no vote minimum exists for it, so none may be assumed`,
        traced_to: ["config/usd_l1_decision_rules_v1.json", "config/usd_l1_factor_rulebook_v1.json"],
        consequence:
          "if the book is chosen as the headline, the minimum arrives with the frozen rulebook it belongs to; if H1 is chosen, the minimum has no authority over it",
      },
      book_version: bookModel.version || null,
      book_status: bookModel.status || null,
      h1_version: h1Model.version || null,
      h1_status: h1Model.status || null,
    },
    research_factors: {
      declared: (contract && contract.counts && contract.counts.factors) || rows.length,
      without_a_book_field:
        (contract && contract.counts && contract.counts.factors_without_inputs) || null,
      excluded: (contract && contract.counts && contract.counts.factors_excluded) || null,
      unmeasurable: (contract && contract.counts && contract.counts.factors_unmeasurable) || null,
      rows: ((contract && contract.factors) || [])
        .filter((factor) => !(factor.book_inputs || []).length)
        .map((factor) => ({
          id: factor.id,
          state: factor.state,
          role: factor.role,
          h1_input: factor.h1_input || null,
          series: factor.series || [],
        })),
      decision: "input-less-rows",
      rule:
        "no row is dropped from this page because it has no input: each is listed with its declared state and the decision that governs it",
    },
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
    plain: "The fetch worked and the series has rows, and the fetch names which agent ran it.",
    technical: "The producing pipeline reached its terminal state for that input: complete, partial or blocked.",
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
    plain:
      "For a historical morning: the source record shows the value was public before 05:00. For a live replay: our own collector holds a receipt from before 05:00.",
    technical:
      "historical reconstruction: published_at_utc at or before the cutoff, with the original operands; sealed live replay: published <= received <= cutoff, with received_at_utc recorded at fetch time.",
    must_not_be_read_as:
      "Not `the fetch succeeded`, and never `a receipt was reconstructed`. A timestamp written during backfill is not a receipt.",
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
  const briefs = definition.decisions || [];
  const goldCard = blockers.find((card) => card.id === "gold_two_instruments") || {};
  const lanes = blockers.find((card) => card.id === "evidence_lanes") || {};

  const results = [
    {
      check: "readiness_is_measured_on_the_requested_period",
      holds:
        period.coverage.matches_requested === true &&
        period.coverage.sessions === period.requested.sessions &&
        period.coverage.measured_on === "the requested period",
      note: `readiness divides by ${period.requested.sessions} and the status artefact measured ${period.coverage.sessions} sessions`,
    },
    {
      check: "the_requested_dates_did_not_move",
      holds:
        period.requested.start === "2024-12-01" &&
        period.requested.end === "2026-11-30" &&
        period.resolution.period_moved === false &&
        period.outcome_gap.sessions_without_outcome > 0,
      note: `${period.requested.start}..${period.requested.end} is unchanged; ${period.outcome_gap.sessions_without_outcome} sessions await an outcome and stay in the period`,
    },
    {
      check: "the_available_preview_keeps_its_own_label",
      holds:
        period.available.start !== period.requested.start &&
        period.available.all_sessions_have_an_outcome === true &&
        period.resolution.preview_is_not_the_period === true,
      note: `${period.available.start}..${period.available.end} is published as "${period.available.label}" and no readiness figure divides by it`,
    },
    {
      check: "the_panel_count_is_never_relabelled",
      holds: period.panel.sessions !== period.requested.sessions && period.resolution.panel_never_relabelled === true,
      note: `${period.panel.sessions} panel mornings stay labelled as panel mornings, against a ${period.requested.sessions}-session requested period`,
    },
    {
      check: "every_workstream_names_an_owner_next_and_completion_label",
      holds: workstreams.every(
        (row) => Boolean(row.owner) && Boolean(row.next) && COMPLETION_IDS.includes(row.completion)
      ),
      note: `${workstreams.length} rows, each with one of ${COMPLETION_IDS.length} completion labels`,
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
      check: "execution_is_defined_for_a_backtest_not_a_broker",
      holds:
        execution.definition.broker_receipt.required_for_a_historical_backtest === false &&
        ["run id", "model version", "dataset version", "controller output", "saved results"].every((field) =>
          execution.definition.fields.some((entry) => entry.field === field)
        ) &&
        Boolean(execution.synthetic_block) &&
        execution.synthetic_block.satisfies.run_id === true &&
        execution.synthetic_block.satisfies.broker_receipt.includes("not required"),
      note:
        "a run id, both versions, the controller output and the saved results define execution; the broker receipt is recorded as live-only " +
        `(live state: ${execution.definition.broker_receipt.live_execution_state})`,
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
      check: "the_synthetic_run_carries_a_run_id_and_a_digest",
      holds: Boolean(
        execution.synthetic_block &&
          execution.synthetic_block.run &&
          execution.synthetic_block.run.run_id &&
          execution.synthetic_block.run.output_sha256 &&
          execution.synthetic_block.run.results_sha256 &&
          execution.synthetic_block.run.dataset.run_version
      ),
      note: execution.synthetic_block
        ? `${execution.synthetic_block.run.run_id} · ${execution.synthetic_block.run.dataset.run_version} · output ${execution.synthetic_block.run.output_sha256.slice(0, 12)}…`
        : "no synthetic run",
    },
    {
      check: "historical_availability_is_not_collection_time",
      holds:
        Boolean(lanes.technical) &&
        lanes.technical.historical_lane.receipt === "nullable" &&
        lanes.technical.sealed_lane.receipt === "required" &&
        lanes.technical.a_receipt_from_backfill !== "allowed",
      note:
        "the historical lane is proved by published_at_utc at or before the cutoff with original operands; a receipt is required only for the sealed lane, and a backfilled timestamp is not one",
    },
    {
      check: "gatherer_progress_names_its_producer",
      holds:
        gatherer.provenance.displayed_progress_comes_from.includes("H1 acquisition") &&
        gatherer.reconciliation.length >= 5 &&
        gatherer.reconciliation.some((row) => row.identity === "period" && row.verdict.startsWith("agrees")) &&
        gatherer.publication.recurring_schedule_required === false,
      note: `${gatherer.reconciliation.length} identities reconciled; scheduled runs required: ${gatherer.publication.recurring_schedule_required}`,
    },
    {
      check: "the_gold_decision_names_its_instruments_and_options",
      holds:
        Array.isArray(goldCard.technical && goldCard.technical.options) &&
        goldCard.technical.options.length >= 4 &&
        goldCard.technical.does_a_403_prove_a_licence_is_needed === false &&
        goldCard.technical.series.length >= 2,
      note: goldCard.technical
        ? `${goldCard.technical.series.length} instruments, ${goldCard.technical.options.length} options, 403 treated as an access fact`
        : "no gold card",
    },
    {
      check: "the_model_decisions_are_concrete",
      holds:
        briefs.length === 3 &&
        briefs.every(
          (brief) =>
            brief.options.length >= 2 &&
            brief.options.some((option) => option.id === brief.recommendation.option) &&
            brief.recommendation.research.length >= 3 &&
            brief.changes_in_the_model.length >= 1 &&
            brief.changes_in_the_data.length >= 1 &&
            brief.remains_untestable.length >= 1
        ),
      note: briefs.map((brief) => `${brief.id} (${brief.options.length} options → ${brief.recommendation.option})`).join("; "),
    },
    {
      check: "the_six_signal_minimum_has_a_traced_authority",
      holds:
        Boolean(definition.authority.six_signal_minimum.declared_in) &&
        definition.authority.six_signal_minimum.applies_to_h1 === false &&
        definition.authority.six_signal_minimum.traced_to.length >= 2,
      note: `the minimum is traced to ${definition.authority.six_signal_minimum.version || "its rulebook"} and does not apply to H1`,
    },
    {
      check: "research_rows_are_not_dropped",
      holds:
        definition.research_factors.rows.length > 0 &&
        definition.research_factors.rows.every((row) => Boolean(row.state)) &&
        definition.research_factors.decision === "input-less-rows",
      note: `${definition.research_factors.rows.length} rows with no book field are listed with their declared state`,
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
function buildInputPath({ run, window, status, contract, book, rules, reconciliation, decision, gatherer, gold }) {
  const period = buildPeriod({ window, run, status });
  const counts = buildInputCounts({ status });
  const document = {
    label: "Input path",
    research_only: true,
    // Anchored to the committed window, never to the reconciliation's build clock: a timestamp that changes on
    // every rebuild would make the screen irreproducible without saying anything a reader can use.
    as_of: (window && window.as_of) || ((run && run.run && run.run.generated_at) || null),
    purpose:
      "One page for the requested period and the open corrections: which period each count belongs to, which workstreams are done and to what standard, what each blocker is, who produced the progress on the page, how a backtest is defined as executed, and the three decisions still to be taken.",
    period,
    workstreams: buildWorkstreams({ period, reconciliation }),
    blockers: buildBlockers({ contract, reconciliation, period, counts, gold }),
    gatherer: buildGatherer({ status, reconciliation, counts, period, gatherer }),
    execution: buildExecution({ run, decision, reconciliation }),
    definition: buildDefinition({ book, rules, contract, reconciliation }),
    completion_labels: COMPLETION_LABELS,
    vocabulary: VOCABULARY,
    sources: [
      "data/usd-layer1-inputs/window-v1.json",
      "data/usd-layer1-inputs/contract-v1.json",
      "data/usd-layer1-inputs/gatherer-assignment-v1.json",
      "data/usd-layer1-inputs/gold-source-check-v1.json",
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
  buildDecisionBriefs,
  buildInputCounts,
  buildChecks,
  weekdaysBetween,
  WORKSTREAM_SPECS,
  STATED_PERIOD,
  FIXTURE_ADAPTER,
  VOCABULARY,
  COMPLETION_LABELS,
  BACKTEST_EXECUTION_FIELDS,
  BROKER_RECEIPT,
};










