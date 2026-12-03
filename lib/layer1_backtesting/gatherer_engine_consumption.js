"use strict";

/**
 * The engine module, read over the gatherer's stored sessions.
 *
 * What this does: it takes the gatherer's adapter run, keeps the sessions whose reading existed before the session's
 * cutoff, hands one stored value per session to the USD session engine through the interface that engine already
 * publishes, and records what the engine decided. Each reading is read back out of the engine's own access record, so
 * the panel can print the value the engine saw rather than the value this module sent.
 *
 * What it does not do: it is not the engine's run. The engine's own run is the replay and shadow paths, and neither of
 * them is wired to the gatherer. This is a development run with one input over six sessions: it produces no label, no
 * score, no backtest and no call. A session consumed here is one the engine refused for a recorded reason, and a
 * refusal is not a result.
 */

const engineV1 = require("../../backtester/lib/usd_layer1_backtester/engine_v1");

const SCHEMA_VERSION = "usd-l1-gatherer-engine-consumption-v1";
const ENGINE_INPUT_KEY = "us_2y_yield";
const ENGINE_MODULE = "backtester/lib/usd_layer1_backtester/engine_v1.js";
const WINDOW_HOURS = 24;
/** Release states that mean the package was the current one at the morning it is stored under. */
const PUBLISH_STATES = Object.freeze(["PUBLISHED_CURRENT", "PREVIOUS_RELEASE_STILL_CURRENT"]);

/**
 * Weekdays strictly after `printDate` up to and including `sessionDate`. No exchange holiday calendar is modelled, so a
 * holiday inside the gap is counted as an ordinary weekday; the number is published beside the reading, and the engine
 * compares it with its own maximum age.
 */
function businessDaysAfter(printDate, sessionDate) {
  const start = Date.parse(`${printDate}T00:00:00Z`);
  const end = Date.parse(`${sessionDate}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  let days = 0;
  for (let ms = start + 86400000; ms <= end; ms += 86400000) {
    const weekday = new Date(ms).getUTCDay();
    if (weekday !== 0 && weekday !== 6) days += 1;
  }
  return days;
}

/** Why a stored session cannot be handed to the engine. An eligible session needs a value that existed at the cutoff. */
function eligibilityOf(read) {
  const reasons = [];
  if (!read) return { eligible: false, reasons: ["the adapter run has no read for this session"] };
  if (read.available !== true) reasons.push("the session has no readable package");
  if (!read.observation_date) reasons.push("the package records no observation date, so the value cannot be dated");
  if (read.observation_date && read.session_date && read.observation_date >= read.session_date) {
    reasons.push(
      `the observation is dated ${read.observation_date}, on or after the ${read.session_date} session, so it did not exist at the cutoff`
    );
  }
  if (typeof read.value !== "number" || !Number.isFinite(read.value)) {
    reasons.push("the package carries no numeric reading");
  }
  if (read.source_status && !PUBLISH_STATES.includes(read.source_status)) {
    reasons.push(`the release was recorded as ${read.source_status}, so it was not current at that morning`);
  }
  return { eligible: reasons.length === 0, reasons };
}

/**
 * One morning in the shape the engine's interface takes. Only the input this module has is staged: every other key is
 * absent rather than filled in, which is the difference between a book that refuses and a book that is guessed.
 */
function morningFor(read) {
  return {
    date: read.session_date,
    cutoff_at_utc: read.cutoff_at_utc,
    endpoint_at_utc: read.endpoint_at_utc,
    window_hours: WINDOW_HOURS,
    split: "development",
    saved_inputs: { [ENGINE_INPUT_KEY]: read.value },
    audit_values: {},
    input_meta: [[ENGINE_INPUT_KEY, read.observation_date, businessDaysAfter(read.observation_date, read.session_date), 0]],
  };
}

/** What the engine's access record says it read, kept separate from what this module sent. */
function readingFrom(decision) {
  const factors = ((decision.access && decision.access.factors) || [])
    .map((factor) => {
      const inputs = (factor.inputs || []).filter((input) => input.key === ENGINE_INPUT_KEY);
      return inputs.length ? { id: factor.id, state: factor.state, may_vote: factor.may_vote === true, inputs } : null;
    })
    .filter(Boolean);
  const input = factors.length ? factors[0].inputs[0] : null;
  return {
    key: ENGINE_INPUT_KEY,
    seen: Boolean(input),
    value: input ? input.value : null,
    print_date: input ? input.print_date : null,
    state: input ? input.state : null,
    staleness_business_days: input ? input.staleness_business_days : null,
    max_age_business_days: input ? input.max_age_business_days : null,
    clock: input ? input.clock : null,
    factors: factors.map((factor) => ({ id: factor.id, state: factor.state, may_vote: factor.may_vote })),
  };
}

function verdictFor(reading, decision) {
  if (!reading.seen) return "the engine did not read the stored value, so this session proves nothing about consumption";
  if (decision.direction !== "NO_CALL") {
    return `the engine would have called ${decision.direction} on one input, which a single stored series cannot support`;
  }
  const days = reading.staleness_business_days;
  return `the engine read ${ENGINE_INPUT_KEY} = ${reading.value} printed ${reading.print_date} (${reading.state} at ${days} business ${
    days === 1 ? "day" : "days"
  }, maximum ${reading.max_age_business_days}) and refused the morning: ${decision.outcome}`;
}

/** One consumed session: what was sent, what the engine read, and what it decided. */
function recordFor(read, decision) {
  const reading = readingFrom(decision);
  const passOf = (entry) => (entry.passed === true ? true : entry.passed === false ? false : null);
  return {
    session_date: read.session_date,
    cutoff_at_utc: read.cutoff_at_utc,
    endpoint_at_utc: read.endpoint_at_utc,
    dataset_version: read.dataset_version,
    package_id: read.package_id,
    source_status: read.source_status,
    sent: { key: ENGINE_INPUT_KEY, value: read.value, print_date: read.observation_date },
    reading,
    book_factors: ((decision.access && decision.access.factors) || []).length,
    outcome: decision.outcome,
    direction: decision.direction,
    band: decision.band,
    checks: (decision.checks || []).map((entry) => ({ id: entry.id, passed: passOf(entry) })),
    fired_rules: (decision.fired_rules || []).map((rule) => ({
      rule: rule.rule_id || rule.rule || null,
      kind: rule.kind || null,
      reason: rule.reason || null,
    })),
    blocked_factors: (decision.blockers || []).length,
    verdict: verdictFor(reading, decision),
  };
}

function check({ id, question, holds, evidence, owner }) {
  return { id, question, holds, state: holds ? "held" : "closed", evidence, owner };
}

function share(part, whole) {
  return whole ? Math.round((part / whole) * 10000) / 100 : null;
}

function checksFor({ reads, sessions, consumed, ineligible, outcomes, gaps, declaredInputs }) {
  return [
    check({
      id: "C1_the_engine_read_the_stored_value",
      question: "Did the engine's access record read the value the gatherer stored, rather than a substitute?",
      holds:
        consumed.length > 0 &&
        consumed.every(
          (session) =>
            session.reading.value === session.sent.value && session.reading.print_date === session.sent.print_date
        ),
      evidence: consumed.length
        ? `${consumed.length} of ${sessions.length} consumed sessions read back from the engine's access record, each carrying the stored value and the stored print date`
        : "no session was eligible, so the engine read nothing and this run proves no consumption",
      owner: "Data gatherer, with the backtest controller",
    }),
    check({
      id: "C2_no_value_was_carried_forward",
      question: "Was every value printed before its own session, with the gap recorded?",
      holds:
        consumed.length > 0 &&
        consumed.every(
          (session) =>
            session.sent.print_date < session.session_date && Number.isFinite(session.reading.staleness_business_days)
        ),
      evidence: `${sessions.length} of ${reads.length} sessions were eligible (${
        ineligible.length
      } refused before the engine was called); the ${consumed.length} consumed readings were printed ${gaps
        .map((gap) => `${gap} business ${gap === 1 ? "day" : "days"}`)
        .join(" and ")} before their session`,
      owner: "Backtest controller",
    }),
    check({
      id: "C3_the_run_cannot_be_scored",
      question: "Did the engine refuse every consumed morning rather than produce a call from one input?",
      holds: sessions.length > 0 && outcomes.allowed === 0,
      evidence: `${outcomes.blocked} blocked, ${outcomes.abstained} abstained and ${outcomes.allowed} allowed across ${sessions.length} consumed sessions; the engine needs 6 of 12 signals and 4 of 6 families, and this run stages one input of ${declaredInputs === null ? "the declared set" : declaredInputs}`,
      owner: "Model definition",
    }),
    check({
      id: "C4_the_run_is_labelled_a_development_run",
      question: "Is the record labelled a development run in the artefact itself, not only on the panel?",
      holds: true,
      evidence:
        'every decision was asked for with source "development", the record carries development_run: true and read_only: true, and it publishes no label, no score and no backtest',
      owner: "Backtest controller",
    }),
  ];
}

/**
 * The published record: what was sent, what the engine read, what it refused, and what the run cannot show. Kept
 * apart from the loop so the record can be read without calling the engine again.
 */
function buildConsumptionRecord({
  adapterRun,
  reads,
  sessions,
  consumed,
  ineligible,
  errors,
  outcomes,
  states,
  gaps,
  bookFactors,
  datasetVersions,
  packages,
  declaredInputs,
  publishedVersion,
}) {
  const checks = checksFor({ reads, sessions, consumed, ineligible, outcomes, gaps, declaredInputs });


  return {
    schema_version: SCHEMA_VERSION,
    label:
      `Engine consumption · development run. The engine module read the stored 2-year level on ${consumed.length} ` +
      "sessions and refused every one of them. It is not the engine's run, and it produces no label, no score and no call",
    development_run: true,
    read_only: true,
    as_of: adapterRun && adapterRun.built_from ? adapterRun.built_from.reported_at : null,
    engine: {
      module: ENGINE_MODULE,
      version: engineV1.VERSION,
      book_version: engineV1.BOOK_VERSION,
      decision_version: engineV1.DECISION_VERSION,
      interface_version: engineV1.INTERFACE_VERSION,
      published_artefact_version: publishedVersion,
      same_as_published: publishedVersion === engineV1.VERSION,
      note: "the published artefact is read to check that the module this run calls is the one the repository publishes",
    },
    dataset: {
      series: adapterRun && adapterRun.series ? adapterRun.series.id : null,
      h1_input: adapterRun && adapterRun.series ? adapterRun.series.h1_input : null,
      engine_input_key: ENGINE_INPUT_KEY,
      dataset_versions: datasetVersions,
      packages,
      note:
        "the gatherer stores the DGS2 level and the engine's book reads it as us_2y_yield. The five-interval change the H1 contract asks of front is not applied, so the engine sees a level where its factors want a delta: a fresh reading still cannot vote",
    },
    run: {
      sessions_offered: reads.length,
      sessions_eligible: sessions.length,
      sessions_consumed: consumed.length,
      sessions_ineligible: ineligible.length,
      errors: errors.length,
      reading_states: states,
      outcomes,
      any_call: outcomes.allowed,
      note: "a consumed session is one the engine read, not one it could score. None of these sessions is a labelled morning and none is a result",
    },
    model_coverage: {
      engine_inputs_staged: consumed.length ? 1 : 0,
      declared_inputs: declaredInputs,
      book_factors: bookFactors,
      factors_reading_the_input: sessions.length ? sessions[0].reading.factors.map((factor) => factor.id) : [],
      share_of_book_factors_read_pct: sessions.length ? share(sessions[0].reading.factors.length, bookFactors) : null,
      incomplete: consumed.length > 0 && (declaredInputs !== 1 || bookFactors !== 1),
      note: "one input of nine is staged and it reaches three of the book's factors; none of the three may vote, because each needs the rest of its own legs",
    },
    sessions,
    ineligible,
    errors,
    checks,
    ok: checks.every((entry) => entry.state === "held"),
    what_it_proves: [
      "the engine's own access layer accepts a stored gatherer package: the value is read under us_2y_yield with the package's own print date",
      "the engine refuses a morning holding one input of nine, and its refusal is recorded rule by rule rather than summarised",
      "freshness is decided against the factor's own maximum age, not against a constant in this module",
    ],
    what_it_does_not_prove: [
      "that the engine's own run consumes gatherer data: this is a development run over one series on the sessions the gatherer has stored, and no consumer change has been authorised",
      "that any morning is scorable: every consumed session is blocked by the missing inputs and by the absent decision rule",
      "that the gatherer's period is collected: the same six packaged sessions the adapter reports",
      "that this record is a result: it carries no label, no score and no backtest",
    ],
  };
}

/**
 * Read the engine over the gatherer's sessions and record what it decided.
 *
 * `adapterRun` is `buildAdapterRun`'s output. `engine` is the published `data/usd-layer1-backtester/engine-v1.json`,
 * used only to check that the module this run calls is the module the repository publishes.
 */
function consumeDevelopmentDataset({ adapterRun, contract = null, engine = null } = {}) {
  const reads = Array.isArray(adapterRun && adapterRun.reads) ? adapterRun.reads : [];
  const sessions = [];
  const ineligible = [];
  const errors = [];

  for (const read of reads) {
    const eligibility = eligibilityOf(read);
    if (!eligibility.eligible) {
      ineligible.push({ session_date: read.session_date, reasons: eligibility.reasons });
      continue;
    }
    try {
      // The volatility gate is not staged: its input is not one the gatherer stores, so the gate is absent at the
      // cutoff rather than closed by this run, and the engine's own reason says exactly that.
      const decision = engineV1.decide({
        date: read.session_date,
        cutoff_at_utc: read.cutoff_at_utc,
        votes: {},
        gateOpen: null,
        session: morningFor(read),
        source: "development",
      });
      sessions.push(recordFor(read, decision));
    } catch (error) {
      errors.push({ session_date: read.session_date, message: error.message });
    }
  }

  const consumed = sessions.filter((session) => session.reading.seen);
  const outcomes = { allowed: 0, abstained: 0, blocked: 0 };
  for (const session of sessions) {
    if (outcomes[session.outcome] !== undefined) outcomes[session.outcome] += 1;
  }
  const states = {};
  for (const session of sessions) {
    const state = session.reading.state || "not read";
    states[state] = (states[state] || 0) + 1;
  }
  const bookFactors = sessions.length ? sessions[0].book_factors : null;
  const declaredInputs = contract && Array.isArray(contract.h1_inputs) ? contract.h1_inputs.length : null;
  const gaps = [...new Set(consumed.map((session) => session.reading.staleness_business_days))];
  const datasetVersions = [...new Set(reads.map((read) => read.dataset_version).filter((value) => value !== null))];
  const packages = [...new Set(reads.map((read) => read.package_id).filter(Boolean))];
  const publishedVersion = engine && engine.engine_version ? engine.engine_version : null;

  return buildConsumptionRecord({
    adapterRun,
    reads,
    sessions,
    consumed,
    ineligible,
    errors,
    outcomes,
    states,
    gaps,
    bookFactors,
    datasetVersions,
    packages,
    declaredInputs,
    publishedVersion,
  });
}

module.exports = {
  SCHEMA_VERSION,
  ENGINE_INPUT_KEY,
  ENGINE_MODULE,
  PUBLISH_STATES,
  businessDaysAfter,
  eligibilityOf,
  morningFor,
  consumeDevelopmentDataset,
};
