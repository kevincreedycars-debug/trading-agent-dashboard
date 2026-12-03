"use strict";

/**
 * The executable half of the candidate specification.
 *
 * data/usd-layer1-inputs/model-candidate-spec-v1.json holds the part a person has to decide: the headline question,
 * the gate wording, which rule is research-supported and which is only proposed, the reduced candidate and its
 * exclusions, and one line per model row that names no input. This module holds the part that must not be written by
 * hand: for every gate it reads the committed artefact that answers it and reports the verdict, so the headline
 * answer changes when the evidence changes and cannot be edited into a different answer.
 *
 * Two rules are worth stating here because both are easy to get wrong in a way nothing else notices:
 *
 *   - a session's two boundaries are resolved independently, each on its own date, from the declared London
 *     transitions. Adding 24 hours to the cutoff agrees on all 521 sessions and still disagrees on 4 of the 730
 *     calendar days in the period — the four Saturday starts that contain the change — and none of those four is a
 *     session, so the error hides completely inside a session count. The chain invariant below fails the moment
 *     somebody implements it that way;
 *   - the nine H1 series are reported as coverage of their own and never as the headline denominator. The headline
 *     counts gates, so a fetched series cannot look like a finished model.
 *
 * Research only. Nothing here places an order, calls a broker, or claims any model's skill.
 */

const session = require("../../backtester/lib/usd_session_engine_interface");

const SPEC_TAGS = Object.freeze(["research_supported", "proposed"]);

/** A gate is either settled or open, and it must say which. */
const GATE_STATES = Object.freeze(["settled", "open"]);

/**
 * What kind of answer a gate is. The distinction is the point: a research conclusion is evidence that already exists,
 * a proposed rule is a choice made here, an open decision needs the owner, and a collection task needs a fetch.
 */
const GATE_KINDS = Object.freeze(["research_conclusion", "proposed_rule", "open_decision", "collection_task"]);

const TAG_LABELS = Object.freeze({
  research_supported: "Research-supported: the evidence exists in this repository and a module enforces or records it",
  proposed: "Proposed: a choice made here, labelled as a choice until the owner ratifies it",
});

const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;

function isoDay(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function utcDay(text) {
  return Date.parse(`${text}T00:00:00Z`);
}

/**
 * Resolve every calendar date in an inclusive range on its own two boundaries.
 *
 * @param {{start: string, end: string}} range ISO dates.
 * @returns {Array<object>} one row per calendar date, Saturday and Sunday included.
 */
function resolveEveryDay(range) {
  const rows = [];
  for (let dayMs = utcDay(range.start); dayMs <= utcDay(range.end); dayMs += DAY_MS) {
    const resolved = session.resolveSession(dayMs);
    rows.push({
      date: isoDay(dayMs),
      cutoff_at_utc: resolved.cutoff_at_utc,
      endpoint_at_utc: resolved.endpoint_at_utc,
      cutoff_abbrev: resolved.cutoff_offset_abbrev,
      endpoint_abbrev: resolved.endpoint_offset_abbrev,
      window_hours: resolved.window_hours,
      is_session: resolved.session_starts_weekday,
    });
  }
  return rows;
}

/**
 * The independent-boundary invariant: a day's endpoint is the next day's cutoff.
 *
 * This holds for every one of the 730 days in the requested period, and it is the check that a
 * `cutoff + 24h` shortcut cannot pass: that shortcut disagrees with the independently resolved endpoint on the 4
 * Saturday starts that straddle a London clock change, days a session count never reaches, so the defect hides
 * inside a count that looks right.
 *
 * @param {Array<object>} days rows from resolveEveryDay.
 * @returns {Array<object>} one entry per calendar date that breaks the chain.
 */
function chainBreaks(days) {
  const breaks = [];
  for (let index = 0; index < days.length - 1; index += 1) {
    const day = days[index];
    const next = days[index + 1];
    if (day.endpoint_at_utc !== next.cutoff_at_utc) {
      breaks.push({
        date: day.date,
        endpoint_at_utc: day.endpoint_at_utc,
        next_cutoff_at_utc: next.cutoff_at_utc,
        window_hours: day.window_hours,
      });
    }
  }
  return breaks;
}

/**
 * Test both boundaries of every London clock change inside the period, plus the Friday and Monday straddling it.
 *
 * The transition instant itself comes from the session contract, not from this module: a year with no declared
 * transition throws there rather than being guessed, and the specification is checked against the same table so the
 * two can never disagree about which Sunday it was.
 *
 * @param {Array<string>} transitions ISO instants named by the specification.
 * @returns {Array<object>} one test per transition, each with its own verdict.
 */
function dstTests(transitions) {
  const london = session.ZONE_TRANSITIONS["Europe/London"];
  return (transitions || []).map((instant) => {
    const instantMs = Date.parse(instant);
    const year = new Date(instantMs).getUTCFullYear();
    const kind =
      london.spring_forward_utc[year] === instant
        ? "spring_forward"
        : london.fall_back_utc[year] === instant
          ? "fall_back"
          : "not_declared";
    if (kind === "not_declared") {
      // The session contract refuses a year it has no transition for, so nothing is resolved here and nothing is
      // guessed: an undeclared instant fails the test rather than silently producing a session.
      return {
        transition: instant,
        kind,
        declared_in_the_session_contract: false,
        expected_saturday_hours: null,
        friday: null,
        saturday: null,
        monday: null,
        holds: false,
        note: "the session contract declares no London transition in this year, so no boundary was resolved",
      };
    }
    const saturdayMs = instantMs - DAY_MS;
    const rows = resolveEveryDay({ start: isoDay(saturdayMs - DAY_MS), end: isoDay(saturdayMs + 2 * DAY_MS) });
    const byDate = new Map(rows.map((row) => [row.date, row]));
    const friday = byDate.get(isoDay(saturdayMs - DAY_MS)) || null;
    const saturday = byDate.get(isoDay(saturdayMs)) || null;
    const monday = byDate.get(isoDay(saturdayMs + 2 * DAY_MS)) || null;
    const expectedSaturdayHours = kind === "spring_forward" ? 23 : kind === "fall_back" ? 25 : null;
    const holds =
      kind !== "not_declared" &&
      Boolean(friday) &&
      Boolean(saturday) &&
      Boolean(monday) &&
      friday.window_hours === 24 &&
      monday.window_hours === 24 &&
      saturday.window_hours === expectedSaturdayHours &&
      saturday.is_session === false &&
      friday.is_session === true &&
      monday.is_session === true &&
      saturday.cutoff_abbrev !== saturday.endpoint_abbrev;
    const pick = (row) =>
      row && {
        date: row.date,
        cutoff_at_utc: row.cutoff_at_utc,
        cutoff_abbrev: row.cutoff_abbrev,
        endpoint_at_utc: row.endpoint_at_utc,
        endpoint_abbrev: row.endpoint_abbrev,
        window_hours: row.window_hours,
        is_session: row.is_session,
      };
    return {
      transition: instant,
      kind,
      declared_in_the_session_contract: kind !== "not_declared",
      expected_saturday_hours: expectedSaturdayHours,
      friday: pick(friday),
      saturday: pick(saturday),
      monday: pick(monday),
      holds,
    };
  });
}

/**
 * Resolve the whole period and report what the session contract actually yields.
 *
 * "Agrees with +24h" is counted over every calendar date, not only over eligible ones, because the 4 dates where
 * the two methods disagree are precisely the 4 that are not sessions. Counting only sessions would report a
 * flawless agreement and hide the defect.
 *
 * @param {object} spec the candidate specification.
 * @param {number} expectedSessions sessions the window artefact says the period contains.
 * @returns {object} the scan plus its own verdict.
 */
function sessionCoverage(spec, expectedSessions) {
  const days = resolveEveryDay(periodRange(spec));
  const sessions = days.filter((day) => day.is_session);
  const transitions = transitionsOf(spec);
  const offsets = {};
  for (const day of sessions) {
    const key = `${day.cutoff_abbrev} -> ${day.endpoint_abbrev}`;
    offsets[key] = (offsets[key] || 0) + 1;
  }
  const disagreeWithPlus24 = days
    .filter((day) => Date.parse(day.cutoff_at_utc) + DAY_MS !== Date.parse(day.endpoint_at_utc))
    .map((day) => ({ date: day.date, window_hours: day.window_hours, is_session: day.is_session }));
  const shortOrLongSessions = sessions
    .filter((day) => day.window_hours !== 24)
    .map((day) => ({ date: day.date, window_hours: day.window_hours }));
  const abbrevChangesInsideSessions = sessions
    .filter((day) => day.cutoff_abbrev !== day.endpoint_abbrev)
    .map((day) => day.date);
  const breaks = chainBreaks(days);
  const first = sessions[0] || null;
  const last = sessions[sessions.length - 1] || null;
  const tests = dstTests(transitions);
  return {
    period: periodRange(spec),
    calendar_days_resolved: days.length,
    sessions: sessions.length,
    expected_sessions: expectedSessions,
    first_session: first && { date: first.date, cutoff_at_utc: first.cutoff_at_utc, endpoint_at_utc: first.endpoint_at_utc },
    last_session: last && { date: last.date, cutoff_at_utc: last.cutoff_at_utc, endpoint_at_utc: last.endpoint_at_utc },
    boundary_offset_pairs: offsets,
    disagrees_with_cutoff_plus_24h: disagreeWithPlus24,
    sessions_that_are_not_24_hours: shortOrLongSessions,
    sessions_containing_a_clock_change: abbrevChangesInsideSessions,
    chain_breaks: breaks,
    dst_tests: tests,
    holds:
      sessions.length === expectedSessions &&
      breaks.length === 0 &&
      shortOrLongSessions.length === 0 &&
      abbrevChangesInsideSessions.length === 0 &&
      // Each declared clock change must leave exactly one date where +24h and the declared clock disagree, and that
      // date must be the ineligible Saturday start.
      disagreeWithPlus24.length === transitions.length &&
      disagreeWithPlus24.every((day) => day.is_session === false) &&
      tests.length > 0 &&
      tests.every((entry) => entry.holds === true),
  };
}

/** The period as start and end ISO dates, from the one string the specification declares. */
function periodRange(spec) {
  const text = String((spec.headline && spec.headline.period) || "");
  const [start, end] = text.split("..");
  if (!start || !end) throw new Error(`the headline period must be written as start..end, got ${JSON.stringify(text)}`);
  return { start: start.trim(), end: end.trim() };
}

/** The clock changes the specification declares for the period, or none if it declares no session block. */
function transitionsOf(spec) {
  const block = (spec && spec.session) || {};
  return block.dst_transitions_inside_the_period || block.dst_transitions || [];
}

/** Count the rules by tag, refusing a tag nobody defined. */
function tagCounts(rules) {
  const counts = {};
  for (const tag of SPEC_TAGS) counts[tag] = 0;
  for (const rule of rules || []) {
    if (!SPEC_TAGS.includes(rule.tag)) {
      throw new Error(`rule ${rule.id} carries tag ${JSON.stringify(rule.tag)}, which is not one of ${SPEC_TAGS.join(", ")}`);
    }
    counts[rule.tag] += 1;
  }
  return counts;
}

/**
 * Report the nine H1 series beside the headline rather than as its denominator.
 *
 * @param {object} contract the input contract, which declares each series and its reachability.
 * @param {object} status the input status, which measures each series session by session.
 * @returns {Array<object>} one row per declared series, joined on its key.
 */
function h1Coverage(contract, status) {
  const declared = (contract && contract.h1_inputs) || [];
  const measured = new Map(((status && status.inputs) || []).map((row) => [row.key, row]));
  return declared.map((input) => {
    const row = measured.get(input.key) || null;
    return {
      key: input.key,
      instrument: input.instrument,
      series: input.series,
      reachability: input.reachability,
      max_age_hours: input.max_age_hours,
      sessions: row ? row.sessions : null,
      eligible: row ? row.eligible : null,
      share_eligible: row ? row.share_eligible : null,
      code: row ? row.code : "not_reported",
      first_blocked: row ? row.first_blocked : null,
      last_blocked: row ? row.last_blocked : null,
    };
  });
}

/**
 * Build the answer the headline shows, from the gates rather than from a sentence somebody typed.
 *
 * @param {object} headline the specification's headline block.
 * @param {Array<object>} gates evaluated gates, in order.
 * @returns {object} the answer, its first blocker, and the gates that hold.
 */
function deriveAnswer(headline, gates) {
  const failing = gates.filter((gate) => gate.holds !== true);
  const holding = gates.filter((gate) => gate.holds === true);
  const first = failing[0] || null;
  return {
    question: headline.question,
    period: headline.period,
    holds: failing.length === 0,
    answer:
      failing.length === 0
        ? `Yes: all ${gates.length} gates hold on ${headline.period}, so the selected model can run on the selected period.`
        : `No: the run stops at ${first.id} (${first.question}) and ${failing.length} of ${gates.length} gates fail: ${failing
            .map((gate) => `${gate.id} (owner: ${gate.owner})`)
            .join("; ")}.`,
    first_blocking_gate: first && { id: first.id, question: first.question, owner: first.owner },
    gates_that_hold: holding.map((gate) => gate.id),
    gates_that_fail: failing.map((gate) => gate.id),
    derived_from: "gates[].holds, each read from the artefact named in gates[].read_from",
  };
}

/**
 * The failed gates, apart from the ones that hold.
 *
 * A readiness verdict that mixes "this is done" with "this is not" is read as a single degree of doneness. The
 * two lists are published separately, and every failed gate carries the plain-English sentence and the work item
 * that would close it, so the answer is a task rather than a decision left open.
 */
function readinessGates(gates) {
  const failed = gates.filter((gate) => gate.holds !== true);
  const holding = gates.filter((gate) => gate.holds === true);
  return {
    failed_count: failed.length,
    holding_count: holding.length,
    total: gates.length,
    headline:
      failed.length === 0
        ? `All ${gates.length} readiness gates hold.`
        : `${failed.length} of ${gates.length} readiness gates fail; the run stops at ${failed[0].id}.`,
    failed: failed.map((gate) => ({
      id: gate.id,
      question: gate.question,
      plain: gate.plain,
      owner: gate.owner,
      why_it_fails: gate.evidence,
      next_action: gate.next_action,
    })),
    holding: holding.map((gate) => ({
      id: gate.id,
      question: gate.question,
      plain: gate.plain,
      owner: gate.owner,
      evidence: gate.evidence,
    })),
  };
}

/**
 * Assemble the executable candidate specification.
 *
 * @param {{spec: object, contract: object, status: object, window: object, execution: object}} inputs the committed
 *   artefacts: the handwritten specification, the input contract, the input status, the requested window and the
 *   execution block from input_path.buildExecution.
 * @returns {object} the specification with every gate answered and every join checked.
 */
function buildCandidateSpec({ spec, contract, status, window, execution }) {
  if (!spec) throw new Error("buildCandidateSpec needs the candidate specification");
  const coverage = sessionCoverage(spec, (status && status.totals && status.totals.sessions) || 0);
  const gates = evaluateGates({ spec, contract, status, window, coverage, execution });
  const counts = tagCounts(spec.rules);
  const seriesCoverage = h1Coverage(contract, status);
  const factors = new Map(((contract && contract.factors) || []).map((factor) => [factor.id, factor]));
  const inputLessRows = (spec.input_less_rows || []).map((row) => {
    const factor = factors.get(row.id) || null;
    if (!factor) throw new Error(`input_less_rows names ${row.id}, which the contract does not declare as a factor`);
    return {
      id: row.id,
      state: factor.state,
      role: factor.role,
      measured_now: row.measured_now,
      effect_on_the_run: row.effect_on_the_run,
      measurable_with: row.measurable_with,
    };
  });
  const totals = (status && status.totals) || {};
  return {
    schema_version: spec.schema_version,
    label: spec.label,
    research_only: spec.research_only,
    as_of: spec.as_of,
    headline: Object.assign({}, spec.headline, { answer: deriveAnswer(spec.headline, gates) }),
    run_subject: spec.run_subject,
    gates,
    readiness_gates: readinessGates(gates),
    settled_decisions: (spec.settled_decisions || []).map((entry) =>
      Object.assign({}, entry, { cited_not_asked: true })
    ),
    open_choices: gates
      .filter((gate) => gate.decision_state === "open" && gate.kind === "open_decision")
      .map((gate) => ({ gate: gate.id, question: gate.question, choice: gate.choice, recommendation: gate.recommendation, owner: gate.owner })),
    session: Object.assign({}, spec.session, {
      coverage,
      period: coverage.period,
    }),
    rules: (spec.rules || []).map((rule) =>
      Object.assign({}, rule, { tag_label: TAG_LABELS[rule.tag], tag_counts_as: rule.tag === "proposed" ? "a choice" : "evidence" }),
    ),
    rule_counts: counts,
    h1_series_coverage: {
      series: seriesCoverage,
      sessions: totals.sessions === undefined ? null : totals.sessions,
      note: "eligible sessions per series, reported beside the headline and never as its denominator",
      ready_mornings: { ready: totals.ready, sessions: totals.sessions, rung: "ready" },
    },
    reduced_candidate: spec.reduced_candidate,
    gold_requirements: spec.gold_requirements,
    input_less_rows: inputLessRows,
    outcome_collection: spec.outcome_collection,
    open_decisions: ((contract && contract.unresolved) || []).map((entry) => ({
      id: entry.id,
      scope: entry.scope,
      what: entry.what,
      next_action: entry.next_action,
    })),
    checks: buildChecks({ spec, contract, status, window, coverage, gates, counts, seriesCoverage, inputLessRows }),
  };
}

/**
 * Answer each gate from the artefact that owns it.
 *
 * The specification writes the question and names the owner; it never writes the verdict. That split is the point:
 * a reader can rewrite a question, and only the repository can move the answer.
 *
 * @param {object} context spec, contract, status, window, coverage and the execution block.
 * @returns {Array<object>} one row per gate, in the specification's order, each with its verdict and its evidence.
 */
function evaluateGates({ spec, contract, status, window, coverage, execution }) {
  const unresolvedIds = ((contract && contract.unresolved) || []).map((entry) => entry.id);
  const models = (contract && contract.models) || [];
  const subject = (spec.run_subject && spec.run_subject.proposed_until_decided) || null;
  const model = models.find((entry) => entry.key === subject) || null;
  const totals = (status && status.totals) || {};
  const inputs = (status && status.inputs) || [];
  const sessions = totals.sessions === undefined ? null : totals.sessions;

  const eligibleEverySession = inputs.filter((row) => row.eligible === sessions && row.blocked === 0);
  const widest = inputs.slice().sort((left, right) => (right.eligible || 0) - (left.eligible || 0))[0] || null;

  const synthetic = (execution && execution.synthetic_block) || null;
  const recorded = (execution && execution.recorded) || null;
  const satisfies = (synthetic && synthetic.satisfies) || {};
  const requiredRunFields = ["run_id", "model_version", "dataset_version", "controller_output", "saved_results"];
  const executionHolds =
    requiredRunFields.every((field) => satisfies[field] === true) &&
    Boolean(recorded && recorded.decision && recorded.decision.path) &&
    String(satisfies.broker_receipt || "").includes("not required");

  const verdicts = {
    M1: {
      holds: !unresolvedIds.includes("U1") && Boolean(spec.run_subject && spec.run_subject.state === "DECIDED"),
      evidence: `run_subject.state is ${spec.run_subject ? spec.run_subject.state : "absent"}; U1 is ${unresolvedIds.includes("U1") ? "open" : "closed"}; the proposed subject is ${subject || "none"}`,
    },
    M2: {
      holds: Boolean(model && model.decision_rules),
      evidence: model
        ? `${model.key} (${model.version}) declares decision_rules ${JSON.stringify(model.decision_rules)}; the other candidate's rule is recorded but its inputs name no unit or operand depth (U10)`
        : "no run subject is named, so there is no rule to read",
    },
    M3: {
      holds:
        inputs.length > 0 &&
        eligibleEverySession.length === inputs.length &&
        totals.ready !== undefined &&
        totals.ready === sessions,
      evidence:
        `${eligibleEverySession.length} of ${inputs.length} inputs are eligible on all ${sessions} sessions; ` +
        `${totals.ready === undefined ? "—" : totals.ready} of ${sessions} mornings ready, ${totals.blocked} blocked; ` +
        `widest ${widest ? `${widest.key} ${widest.eligible}/${widest.sessions}` : "none"}; ` +
        `the blocker is a missing value per input, not a missing unit (${inputs.reduce((total, row) => total + (row.blocked || 0), 0)} blocked input-cells)`,
    },
    M4: {
      holds: coverage.holds,
      evidence:
        `${coverage.sessions} sessions resolved on ${coverage.calendar_days_resolved} calendar dates, ` +
        `${coverage.chain_breaks.length} chain breaks, ${coverage.sessions_that_are_not_24_hours.length} sessions that are not 24 hours, ` +
        `${coverage.disagrees_with_cutoff_plus_24h.length} dates where +24h would disagree (all ineligible: ${coverage.disagrees_with_cutoff_plus_24h.every((day) => day.is_session === false)}), ` +
        `${coverage.dst_tests.filter((entry) => entry.holds).length}/${coverage.dst_tests.length} clock-change tests hold`,
    },
    M5: {
      holds: Boolean(window && window.outcome_coverage) && window.outcome_coverage.sessions_without_outcome === 0,
      evidence: window && window.outcome_coverage
        ? `${window.outcome_coverage.sessions_without_outcome} of the sessions have no committed outcome, ${window.outcome_coverage.first_session_without_outcome}..${window.outcome_coverage.last_session_without_outcome}; last committed ${window.outcome_coverage.last_committed_session}`
        : "no outcome artefact is in hand",
    },
    M6: {
      holds: executionHolds,
      evidence: synthetic
        ? `the labelled synthetic run carries a run id, both versions, the controller output digest and the saved results; the recorded chain wrote a decision to ${recorded && recorded.decision ? recorded.decision.path : "an unrecorded path"}; neither is a full-input morning`
        : "no execution block is in hand",
    },
  };

  return ((spec && spec.gates) || []).map((gate) => {
    const verdict = verdicts[gate.id] || { holds: false, evidence: "this gate has no evaluator, so it cannot hold" };
    return {
      id: gate.id,
      question: gate.question,
      plain: gate.plain || null,
      owner: gate.owner,
      closes_with: gate.closes_with,
      next_action: gate.next_action || null,
      read_from: gate.read_from,
      decision_state: gate.decision_state || null,
      kind: gate.kind || null,
      choice: gate.choice || null,
      recommendation: gate.recommendation || null,
      holds: verdict.holds === true,
      evidence: verdict.evidence,
    };
  });
}

/**
 * Check the joins the specification depends on, so a drift between the handwritten file and the measured artefacts
 * fails the build instead of publishing a stale sentence.
 *
 * @param {object} context the artefacts plus the freshly computed coverage, gates, tag counts and joins.
 * @returns {{status: string, ok: boolean, failed: Array<string>, results: Array<object>}} the checks and their verdict.
 */
function buildChecks(context) {
  const results = joinChecks(context).concat(artefactChecks(context));
  const failed = results.filter((check) => !check.holds).map((check) => check.check);
  return { status: failed.length === 0 ? "PASS" : "FAIL", ok: failed.length === 0, failed, results };
}

/** The joins inside the specification: gates, tags, the input-less rows and the nine reported series. */
function joinChecks({ spec, contract, status, gates, counts, seriesCoverage, inputLessRows }) {
  const totals = (status && status.totals) || {};
  const coverageByKey = h1Coverage(contract, status);
  return [
    {
      check: "gate_verdicts_are_complete",
      what: "every gate in the specification has an evaluator and an evidence string",
      holds: gates.length === (spec.gates || []).length && gates.every((gate) => gate.evidence && gate.evidence.length > 0),
      note: `${gates.length} gates evaluated, ${gates.filter((gate) => gate.holds).length} hold`,
    },
    {
      check: "failed_gates_are_explained_and_owned",
      what:
        "every failing gate carries a plain-English sentence, an owner and the work item that would close it, so the " +
        "verdict is a task and not an unanswered decision",
      holds: gates
        .filter((gate) => !gate.holds)
        .every(
          (gate) =>
            Boolean(gate.plain && gate.plain.length > 40) &&
            Boolean(gate.owner) &&
            Boolean(gate.next_action && gate.next_action.work && gate.next_action.implementation)
        ),
      note: `${gates.filter((gate) => !gate.holds).length} failing gates, ${gates.filter((gate) => gate.plain).length} of ${gates.length} carry a plain sentence`,
    },
    {
      check: "rule_tags_are_known",
      what: "every rule carries one of the two declared tags, and the counts add up",
      holds:
        counts.research_supported + counts.proposed === (spec.rules || []).length &&
        (spec.rules || []).every((rule) => Boolean(TAG_LABELS[rule.tag])),
      note: `${counts.research_supported} research-supported, ${counts.proposed} proposed, ${(spec.rules || []).length} rules`,
    },
    {
      check: "gates_declare_their_state",
      what:
        "every gate says whether it is settled or open and what kind of answer it is, so a research conclusion cannot " +
        "read as an open question, or an open choice as a finding",
      holds:
        gates.every((gate) => GATE_STATES.includes(gate.decision_state) && GATE_KINDS.includes(gate.kind)) &&
        gates.every((gate) => (gate.decision_state === "settled") === (gate.kind === "research_conclusion")),
      note: `${gates.filter((gate) => gate.decision_state === "settled").length} settled, ${gates.filter((gate) => gate.decision_state === "open").length} open`
    },
    {
      check: "open_choices_name_the_choice_and_a_recommendation",
      what: "every open decision names the specific choice and a recommendation, and every collection task names the work it needs",
      holds:
        gates
          .filter((gate) => gate.kind === "open_decision")
          .every((gate) => Boolean(gate.choice && gate.choice.length > 20) && Boolean(gate.recommendation && gate.recommendation.length > 20)) &&
        gates.filter((gate) => gate.kind === "collection_task").every((gate) => Boolean(gate.next_action && gate.next_action.work)),
      note: `${gates.filter((gate) => gate.kind === "open_decision").length} open choices, ${gates.filter((gate) => gate.kind === "collection_task").length} collection tasks`
    },
    {
      check: "settled_decisions_are_cited_not_re_asked",
      what: "a settled decision carries its evidence and says why it is not being put back to the owner",
      holds:
        (spec.settled_decisions || []).length > 0 &&
        (spec.settled_decisions || []).every((entry) => entry.id && entry.decision && entry.evidence && entry.not_re_asked),
      note: `${(spec.settled_decisions || []).length} settled decisions cited`
    },
    {
      check: "headline_states_its_principles",
      what: "the headline states the readiness rule and the calendar-vintage rule instead of leaving them to prose elsewhere",
      holds: Boolean(
        spec.headline && spec.headline.principles && spec.headline.principles.readiness && spec.headline.principles.calendar_vintage
      ),
      note:
        spec.headline && spec.headline.principles
          ? `principles: ${Object.keys(spec.headline.principles).join(", ")}`
          : "no principles stated"
    },
    {
      check: "input_less_rows_join_the_contract",
      what: "every row that names no input is a factor the contract declares, and the count matches the contract",
      holds: inputLessRows.length === ((contract && contract.counts && contract.counts.factors_without_inputs) || 0),
      note: `${inputLessRows.length} rows, contract counts ${
        contract && contract.counts ? contract.counts.factors_without_inputs : "—"
      } factors without inputs`,
    },
    {
      check: "h1_series_are_all_reported",
      what: "all nine declared series are reported, each measured over the full session count",
      holds:
        coverageByKey.length === (totals.inputs || 0) && coverageByKey.every((row) => row.sessions === totals.sessions),
      note: `${seriesCoverage.length} series reported over ${totals.sessions} sessions`,
    },
  ];
}


/** The joins against the committed artefacts: the session list, the outcome gap and the reduced candidate. */
function artefactChecks({ spec, contract, window, coverage }) {
  const declared = (window && window.window) || {};
  const outcome = (window && window.outcome_coverage) || {};
  const task = spec.outcome_collection || {};
  const reduced = spec.reduced_candidate || {};
  const h1Keys = ((contract && contract.h1_inputs) || []).map((input) => input.key);
  const includes = (reduced.includes || []).slice();
  const excludes = (reduced.excludes || []).map((row) => row.input);
  const covered = includes.concat(excludes);

  const boundaryRows = resolveEveryDay(periodRange(spec));
  const committedSessions = (window && window.sessions) || [];
  const boundaryMismatches = committedSessions
    .map((row) => {
      const resolved = boundaryRows.find((day) => day.date === row.date);
      if (!resolved) return { date: row.date, why: "the session contract does not resolve this date" };
      if (resolved.cutoff_at_utc !== row.cutoff_at_utc || resolved.endpoint_at_utc !== row.endpoint_at_utc) {
        return {
          date: row.date,
          why: "the resolved boundaries differ from the committed session list",
          resolved: { cutoff_at_utc: resolved.cutoff_at_utc, endpoint_at_utc: resolved.endpoint_at_utc },
          committed: { cutoff_at_utc: row.cutoff_at_utc, endpoint_at_utc: row.endpoint_at_utc },
        };
      }
      return null;
    })
    .filter(Boolean);

  return [
    {
      check: "sessions_match_the_window_artefact",
      what: "the resolved period yields the same calendar days and the same session count the window artefact records",
      holds: coverage.sessions === declared.session_count && coverage.calendar_days_resolved === declared.calendar_days,
      note: `${coverage.sessions} sessions on ${coverage.calendar_days_resolved} calendar days, committed ${declared.session_count} on ${declared.calendar_days}`,
    },
    {
      check: "boundaries_match_the_window_artefact",
      what: "each committed session's cutoff and endpoint equal the ones resolved here, boundary by boundary",
      holds: committedSessions.length > 0 && boundaryMismatches.length === 0,
      note:
        boundaryMismatches.length === 0
          ? `${committedSessions.length} committed sessions agree on both boundaries`
          : `${boundaryMismatches.length} sessions disagree: ${JSON.stringify(boundaryMismatches.slice(0, 3))}`,
    },
    {
      check: "outcome_gap_matches_the_window",
      what: "the collection task in the specification is the gap the window artefact measures",
      holds:
        task.sessions === outcome.sessions_without_outcome &&
        task.first_missing === outcome.first_session_without_outcome &&
        task.last_missing === outcome.last_session_without_outcome &&
        task.last_committed_outcome === outcome.last_committed_session,
      note: `${task.sessions} sessions in the task, ${outcome.sessions_without_outcome} measured without an outcome`,
    },
    {
      check: "reduced_candidate_is_the_complement",
      what: "the reduced candidate names every declared series once, as included or as excluded, and claims no call",
      holds:
        covered.length === h1Keys.length &&
        new Set(covered).size === h1Keys.length &&
        h1Keys.every((key) => covered.includes(key)) &&
        reduced.produces_a_call === false,
      note: `${includes.join(", ")} included; ${excludes.join(", ")} excluded; produces_a_call ${reduced.produces_a_call}`,
    },
    {
      check: "headline_period_matches_the_window",
      what: "the period the headline asks about is the period the window artefact requests",
      holds: periodRange(spec).start === declared.requested_start && periodRange(spec).end === declared.requested_end,
      note: `headline ${periodRange(spec).start}..${periodRange(spec).end}, requested ${declared.requested_start}..${declared.requested_end}`,
    },
  ];
}

module.exports = {
  SPEC_TAGS,
  TAG_LABELS,
  resolveEveryDay,
  chainBreaks,
  dstTests,
  sessionCoverage,
  h1Coverage,
  evaluateGates,
  deriveAnswer,
  readinessGates,
  buildChecks,
  buildCandidateSpec,
};
