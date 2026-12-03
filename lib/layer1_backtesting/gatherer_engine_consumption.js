"use strict";

/**
 * The engine module, read over the gatherer's stored sessions through the controller's own input path.
 *
 * What this does: it takes the gatherer's adapter run, keeps the sessions whose reading existed before the session's
 * cutoff, assembles them into the controller's dataset shape, and runs them through `runBacktest` - the published
 * entry point that validates a morning, calls the model adapter and scores the returned call. Each reading is read
 * back out of the engine's own access record, so the panel can print the value the engine saw rather than the value
 * this module sent.
 *
 * Which model the rules belong to is recorded, not assumed. The adapter this run registers is the legacy 25-factor
 * book (`usd_candidate_25f_v1`), because the book is the only contract in the tree that has decision rules at all:
 * its frozen file requires six of twelve voting signals and four of six families before a direction may be issued.
 * The selected model is H1 (`usd_l1_25f_h1`), which declares nine series and *no* decision rule - its entry in the
 * contract carries `decision_rules: null`. So the refusal recorded here is the book's, and it is evidence that the
 * controller and the book engine accept gathered packages. It is not H1 validation, and this record says so.
 *
 * What it does not do: it is not the engine's own run. The engine's own run is the replay and shadow paths, and
 * neither of them is wired to the gatherer. This is a development run with one input over six sessions: it produces
 * no label, no score, no backtest and no call. A session consumed here is one the engine refused for a recorded
 * reason, and a refusal is not a result.
 */

const controller = require("../../backtester/lib/usd_layer1_backtester/backtest_controller");
const engineV1 = require("../../backtester/lib/usd_layer1_backtester/engine_v1");
const decisionRules = require("../../backtester/lib/usd_layer1_backtester/decision_rules_v1");
const { sha256, stableStringify } = require("./engine");

const SCHEMA_VERSION = "usd-l1-gatherer-engine-consumption-v1";
const ENGINE_INPUT_KEY = "us_2y_yield";
const ENGINE_MODULE = "backtester/lib/usd_layer1_backtester/engine_v1.js";
const WINDOW_HOURS = 24;
/** Release states that mean the package was the current one at the morning it is stored under. */
const PUBLISH_STATES = Object.freeze(["PUBLISHED_CURRENT", "PREVIOUS_RELEASE_STILL_CURRENT"]);

/**
 * The contract that owns the eligibility rule this run applies.
 *
 * Read from the frozen decision file at require time, so the numbers the record prints are the numbers the engine
 * enforced. Nothing here restates them by hand: `decisionRules.CONFIG.eligibility` is the same object `engineV1`
 * reads when it decides whether a morning may issue a direction.
 */
const BOOK_MODEL = Object.freeze({
  key: "usd_candidate_25f_v1",
  label: "Legacy USD 25-factor book v1.0.0",
  role: "intended_book",
  book_version: engineV1.BOOK_VERSION,
  decision_version: engineV1.DECISION_VERSION,
  rules_file: "config/usd_l1_decision_rules_v1.json",
  frozen_on: decisionRules.FROZEN_ON,
  voting_signals: decisionRules.SIGNAL_COUNT,
  families: decisionRules.FAMILIES.length,
  eligibility: Object.freeze({
    min_usable_signals: decisionRules.CONFIG.eligibility.min_usable_signals,
    min_usable_families: decisionRules.CONFIG.eligibility.min_usable_families,
    volatility_gate: decisionRules.CONFIG.eligibility.volatility_gate,
    note: decisionRules.CONFIG.eligibility.note,
  }),
});

/** The model the page is being built for, and the fact that it has no rule to apply yet. */
const H1_MODEL = Object.freeze({
  key: "usd_l1_25f_h1",
  label: "USD-L1-25F-H1-v0.1.0",
  version: "USD-L1-25F-H1-v0.1.0",
  declared_series: 9,
});

/** The rules each contract owns, in the words the artefacts use. Built from those artefacts, never typed. */
function modelIdentity(contract) {
  const h1 = ((contract && contract.models) || []).find((entry) => entry.key === H1_MODEL.key) || null;
  return {
    statement:
      `The rule this run applies - at least ${BOOK_MODEL.eligibility.min_usable_signals} of ${BOOK_MODEL.voting_signals} ` +
      `voting signals and ${BOOK_MODEL.eligibility.min_usable_families} of ${BOOK_MODEL.families} families - belongs to ` +
      `${BOOK_MODEL.key}, the frozen legacy book. It is not ${H1_MODEL.key}'s rule, and a refusal under it says nothing ` +
      `about H1: H1 declares ${H1_MODEL.declared_series} series and no decision rule at all.`,
    rules_applied: {
      key: BOOK_MODEL.key,
      label: BOOK_MODEL.label,
      role: BOOK_MODEL.role,
      book_version: BOOK_MODEL.book_version,
      decision_version: BOOK_MODEL.decision_version,
      rules_file: BOOK_MODEL.rules_file,
      frozen_on: BOOK_MODEL.frozen_on,
      voting_signals: BOOK_MODEL.voting_signals,
      families: BOOK_MODEL.families,
      eligibility: BOOK_MODEL.eligibility,
    },
    selected_model: {
      key: H1_MODEL.key,
      version: H1_MODEL.version,
      declared_series: H1_MODEL.declared_series,
      decision_rules: h1 ? h1.decision_rules : null,
      decision_rules_declared_null: h1 ? h1.decision_rules === null : null,
      source: "data/usd-layer1-inputs/contract-v1.json#models[]",
    },
    ownership: [
      {
        rule: `at least ${BOOK_MODEL.eligibility.min_usable_signals} usable voting signals of ${BOOK_MODEL.voting_signals}`,
        owner: BOOK_MODEL.key,
        source: `${BOOK_MODEL.rules_file}#eligibility.min_usable_signals`,
      },
      {
        rule: `at least ${BOOK_MODEL.eligibility.min_usable_families} usable families of ${BOOK_MODEL.families}`,
        owner: BOOK_MODEL.key,
        source: `${BOOK_MODEL.rules_file}#eligibility.min_usable_families`,
      },
      {
        rule: "the volatility gate must be defined and open before a direction may be issued",
        owner: BOOK_MODEL.key,
        source: `${BOOK_MODEL.rules_file}#eligibility.volatility_gate`,
      },
      {
        rule: "any decision rule at all",
        owner: `${H1_MODEL.key} declares none`,
        source: "data/usd-layer1-inputs/contract-v1.json#models[usd_l1_25f_h1].decision_rules",
      },
    ],
    h1_validated: false,
    h1_validation_reason:
      `${H1_MODEL.key} has no frozen decision rule in this tree, so no run can score, refuse or validate it. ` +
      "A refusal produced by another contract's rules is recorded as that contract's, never as H1's eligibility.",
  };
}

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

function checksFor({ reads, sessions, consumed, ineligible, outcomes, gaps, declaredInputs, controllerRun, identity }) {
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
      evidence: `${outcomes.blocked} blocked, ${outcomes.abstained} abstained and ${outcomes.allowed} allowed across ${sessions.length} consumed sessions; the eligibility rule is ${BOOK_MODEL.key}'s (${BOOK_MODEL.rules_file}: ${BOOK_MODEL.eligibility.min_usable_signals} of ${BOOK_MODEL.voting_signals} voting signals and ${BOOK_MODEL.eligibility.min_usable_families} of ${BOOK_MODEL.families} families), and this run stages one input of ${declaredInputs === null ? "the declared set" : declaredInputs}`,
      owner: `Model definition - ${BOOK_MODEL.key}, not ${H1_MODEL.key}`,
    }),
    check({
      id: "C4_the_run_is_labelled_a_development_run",
      question: "Is the record labelled a development run in the artefact itself, not only on the panel?",
      holds: true,
      evidence:
        'every decision was asked for with source "development", the record carries development_run: true and read_only: true, and it publishes no label, no score and no backtest',
      owner: "Backtest controller",
    }),
    check({
      id: "C5_the_controller_path_read_the_stored_dataset",
      question: "Did the controller's own input path select and read the stored sessions, rather than this module calling the engine directly?",
      holds:
        Boolean(controllerRun) &&
        consumed.length > 0 &&
        controllerRun.consumption.sessions_read_by_engine === consumed.length &&
        controllerRun.consumption.sessions_offered === sessions.length,
      evidence: controllerRun
        ? `${controllerRun.controller_version} ran ${controllerRun.consumption.sessions_offered} session(s) with ` +
          `validation ${controllerRun.validation_mode}; the engine read ${controllerRun.consumption.sessions_read_by_engine} of them ` +
          `and made ${controllerRun.consumption.calls} call(s). Run id ${controllerRun.run_id}`
        : "no controller run was recorded, so nothing here proves the controller consumed the dataset",
      owner: "Backtest controller",
    }),
    check({
      id: "C6_the_refusal_belongs_to_the_book_not_to_h1",
      question: "Is the eligibility rule attributed to the contract that owns it, with H1's own rules recorded as absent rather than borrowed?",
      holds:
        Boolean(identity) &&
        identity.rules_applied.key === BOOK_MODEL.key &&
        identity.selected_model.key === H1_MODEL.key &&
        identity.selected_model.decision_rules_declared_null === true &&
        identity.h1_validated === false,
      evidence: identity
        ? `${identity.rules_applied.key} owns the ${identity.rules_applied.eligibility.min_usable_signals}-of-` +
          `${identity.rules_applied.voting_signals} / ${identity.rules_applied.eligibility.min_usable_families}-of-` +
          `${identity.rules_applied.families} rule; ${identity.selected_model.key} declares decision_rules ` +
          `${identity.selected_model.decision_rules === null ? "null" : JSON.stringify(identity.selected_model.decision_rules)}, ` +
          "so this run is recorded as H1 not validated"
        : "the rule ownership is not recorded, so a reader cannot tell which model refused",
      owner: "Model definition",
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
  controllerRun,
  identity,
}) {
  const checks = checksFor({ reads, sessions, consumed, ineligible, outcomes, gaps, declaredInputs, controllerRun, identity });


  return {
    schema_version: SCHEMA_VERSION,
    label:
      `Controller consumption · development run. ${controllerRun ? controllerRun.controller_version : "The controller"} ` +
      `ran ${reads.length} stored session(s) through its own input path and the ${BOOK_MODEL.key} adapter read the ` +
      `stored 2-year level on ${consumed.length} of them, refusing every one. It is not the engine's run, it is not ` +
      "H1's rule and it produces no label, no score and no call",
    development_run: true,
    read_only: true,
    as_of: adapterRun && adapterRun.built_from ? adapterRun.built_from.reported_at : null,
    model_identity: identity,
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
    controller_run: controllerRun,
    checks,
    ok: checks.every((entry) => entry.state === "held"),
    what_it_proves: [
      "the controller's own input path - runBacktest, the same entry point the screenshots and CLI use - accepts a dataset assembled from the gatherer's stored packages: it validates each morning, calls the registered adapter, and scores the returned call",
      "the engine's own access layer accepts a stored gatherer package inside a controller run: the value is read under us_2y_yield with the package's own print date",
      `the refusal recorded here is ${BOOK_MODEL.key}'s, produced by its frozen eligibility rule, and it is recorded rule by rule rather than summarised`,
      "freshness is decided against the factor's own maximum age, not against a constant in this module",
    ],
    what_it_does_not_prove: [
      "that the engine's own run consumes gatherer data: this is a development run over one series on the sessions the gatherer has stored, and no consumer change has been authorised",
      `that ${H1_MODEL.key} is eligible, validated or refusable: H1 declares no decision rule, so this run cannot produce an H1 verdict either way`,
      "that any morning is scorable: every consumed session is blocked by the missing inputs and by the absent H1 decision rule",
      "that the gatherer's period is collected: the same six packaged sessions the adapter reports",
      "that this record is a result: it carries no label, no score and no backtest",
    ],
  };
}

/** The controller's dataset shape for these sessions. Assembled, labelled, and never written to disk by this module. */
function controllerDataset({ reads, adapterRun }) {
  const versions = [...new Set(reads.map((read) => read.dataset_version).filter((value) => value !== null))];
  const reportedAt = adapterRun && adapterRun.built_from ? adapterRun.built_from.reported_at : null;
  return {
    schema_version: "usd-l1-backtester-run-v1",
    generated_at: reportedAt,
    research_only: true,
    run: {
      run_version: `gatherer-development-v${versions.length ? versions.join("-") : "unstated"}`,
      generated_at: reportedAt,
      note:
        "assembled by lib/layer1_backtesting/gatherer_engine_consumption.js from the gatherer's stored packages; it is not " +
        "a committed run artefact and it covers only the sessions the gatherer has packaged",
    },
    sessions: reads.map((read) => ({
      date: read.session_date,
      cutoff_at_utc: read.cutoff_at_utc,
      endpoint_at_utc: read.endpoint_at_utc,
      window_hours: WINDOW_HOURS,
      split: "development",
      saved_inputs: { [ENGINE_INPUT_KEY]: read.value },
      input_meta: [
        [ENGINE_INPUT_KEY, read.observation_date, businessDaysAfter(read.observation_date, read.session_date), 0],
      ],
    })),
  };
}

/**
 * The adapter this run registers with the controller.
 *
 * It wraps `engineV1.decide` - the module's own entry point - so the controller's validation, adapter call and scoring
 * all run exactly as they do for a registered model. It is the legacy book's adapter and says so: the eligibility rule
 * the engine applies is the book's, and registering it under the book's key is what keeps that attribution checkable.
 * The engine's decision is journalled before the controller's call record is shaped, so the access record the panel
 * prints is the engine's own rather than a summary written here.
 */
function bookAdapter({ readsByDate, journal }) {
  return {
    id: BOOK_MODEL.key,
    identity: `${BOOK_MODEL.book_version} + ${BOOK_MODEL.decision_version}`,
    label: `${BOOK_MODEL.label} (owns the eligibility rule; not ${H1_MODEL.key})`,
    role: BOOK_MODEL.role,
    version: `${BOOK_MODEL.book_version} / ${BOOK_MODEL.decision_version}`,
    source: ENGINE_MODULE,
    inputKeys: [ENGINE_INPUT_KEY],
    evaluate: ({ date, values }) => {
      const read = readsByDate.get(date) || null;
      // The value the engine is handed is the value the controller validated, so a substitution by either side would
      // show up in C1 rather than being hidden by this module re-reading its own copy.
      const sent = values && Object.prototype.hasOwnProperty.call(values, ENGINE_INPUT_KEY) ? values[ENGINE_INPUT_KEY] : null;
      const decision = engineV1.decide({
        date,
        cutoff_at_utc: read ? read.cutoff_at_utc : null,
        votes: {},
        gateOpen: null,
        session: morningFor(Object.assign({}, read, { value: sent })),
        source: "development",
      });
      journal.set(date, decision);
      const firstBlocker = (decision.fired_rules || []).find((rule) => rule.reason);
      return {
        direction: "NO_CALL",
        reason: firstBlocker ? `${decision.outcome}: ${firstBlocker.reason}` : String(decision.outcome),
        model: BOOK_MODEL.key,
        version: `${BOOK_MODEL.book_version} / ${BOOK_MODEL.decision_version}`,
      };
    },
  };
}

/**
 * Run the eligible sessions through the controller's own input path.
 *
 * The controller resolves the adapter, validates each morning, calls `evaluate` and scores what comes back. What this
 * returns is the controller's report plus the journal of decisions its adapter produced, so the consumption record can
 * be assembled from both without a second engine call.
 */
function runThroughController({ reads, adapterRun }) {
  const dataset = controllerDataset({ reads, adapterRun });
  const readsByDate = new Map(reads.map((read) => [read.session_date, read]));
  const journal = new Map();
  const report = controller.runBacktest({
    dataset,
    adapter: bookAdapter({ readsByDate, journal }),
    validationMode: "structural",
  });
  return { report, journal, dataset };
}

/**
 * Read the engine over the gatherer's sessions through the controller and record what it decided.
 *
 * `adapterRun` is `buildAdapterRun`'s output. `engine` is the published `data/usd-layer1-backtester/engine-v1.json`,
 * used only to check that the module this run calls is the module the repository publishes.
 */
function consumeDevelopmentDataset({ adapterRun, contract = null, engine = null } = {}) {
  const reads = Array.isArray(adapterRun && adapterRun.reads) ? adapterRun.reads : [];
  const sessions = [];
  const ineligible = [];
  const errors = [];

  const eligible = [];
  for (const read of reads) {
    const eligibility = eligibilityOf(read);
    if (!eligibility.eligible) {
      ineligible.push({ session_date: read.session_date, reasons: eligibility.reasons });
      continue;
    }
    eligible.push(read);
  }

  const { report, journal } = runThroughController({ reads: eligible, adapterRun });
  const byDate = new Map((report.decisions || []).map((decision) => [decision.date, decision]));
  for (const read of eligible) {
    const decision = journal.get(read.session_date);
    if (decision) {
      sessions.push(recordFor(read, decision));
      continue;
    }
    // The controller refused the morning before the adapter was called. Its own reasons are the record, not a guess.
    const controllerDecision = byDate.get(read.session_date) || null;
    const reasons =
      controllerDecision && controllerDecision.validation
        ? (controllerDecision.validation.reasons || []).map((entry) => entry.message || entry.code)
        : ["the controller produced no decision for this session"];
    errors.push({
      session_date: read.session_date,
      stage: "controller_validation",
      message: reasons.join("; "),
    });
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
  const identity = modelIdentity(contract);

  const runId = `run-${sha256(
    stableStringify({
      dataset: report.dataset.run_version,
      model: report.layer1.identity,
      sessions: report.dataset.sessions,
      validation_mode: report.validation_mode,
    })
  ).slice(0, 12)}`;
  const controllerRun = {
    label: "Controller consumption · development run, read-only",
    development_run: true,
    counts_as_evidence: "connection only: it proves the controller selected this dataset and the adapter read it",
    controller_version: report.controller_version,
    run_id: runId,
    run_id_basis:
      "sha256 over dataset run_version + model identity + session count + validation mode, first 12 hex characters",
    validation_mode: report.validation_mode,
    model: {
      key: report.layer1.id,
      identity: report.layer1.identity,
      label: report.layer1.label,
      version: report.layer1.version,
      role: report.layer1.role,
      owns_the_eligibility_rule: true,
    },
    selected_model: identity.selected_model,
    dataset: {
      source:
        "data/usd-layer1-inputs/gatherer-assignment-v1.json#runtime_evidence.manifest.packages.rows, read through the adapter run",
      run_version: report.dataset.run_version,
      schema_version: report.dataset.schema_version,
      sessions: report.dataset.sessions,
      generated_at: report.dataset.generated_at,
      session_dates: reads.map((read) => read.session_date),
      dataset_versions: datasetVersions,
      packages,
    },
    consumption: {
      sessions_offered: report.dataset.sessions,
      sessions_read_by_engine: consumed.length,
      sessions_blocked_by_controller: errors.length,
      calls: (report.decisions || []).filter((decision) => decision.call && decision.call.direction !== "NO_CALL").length,
      outcomes,
      pooled: report.summary ? report.summary.pooled : null,
    },
    note:
      "the controller returned a decision for every session it accepted; each decision is NO_CALL because the adapter " +
      "records the engine's refusal rather than inventing a direction from one input",
  };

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
    controllerRun,
    identity,
  });
}

module.exports = {
  SCHEMA_VERSION,
  ENGINE_INPUT_KEY,
  ENGINE_MODULE,
  PUBLISH_STATES,
  BOOK_MODEL,
  H1_MODEL,
  businessDaysAfter,
  eligibilityOf,
  morningFor,
  modelIdentity,
  controllerDataset,
  runThroughController,
  consumeDevelopmentDataset,
};
