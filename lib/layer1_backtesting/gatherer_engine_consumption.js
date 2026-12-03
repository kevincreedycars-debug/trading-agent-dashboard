"use strict";

/**
 * Does the actual engine consume the adapter's development dataset?
 *
 * The adapter (lib/layer1_backtesting/gatherer_adapter.js) produces a session-keyed frame. This module hands those
 * sessions to the same decision engine the replay and the shadow workflow call
 * (backtester/lib/usd_layer1_backtester/engine_v1.js), so the connection is shown by an execution record rather
 * than asserted in prose. Nothing is written into the engine's own run: this is a development run over one input,
 * with no label, no score and no claim about an edge.
 *
 * Eligible means structural, and it is decided before the engine is called:
 *
 *   - every frame row for the session is usable (the stored component is complete);
 *   - the stored observation is dated strictly before the session date;
 *   - the stored source status is a published release carried into that morning.
 *
 * Freshness, cutoff and coverage are the engine's own checks, not this module's: a session that reaches the engine
 * is recorded with whatever the engine decided, including a refusal.
 */

const engineV1 = require("../../backtester/lib/usd_layer1_backtester/engine_v1");

const SCHEMA_VERSION = "usd-l1-gatherer-engine-consumption-v1";
/** A release the gatherer recorded as published, and one it recorded as still current from the previous release. */
const ELIGIBLE_SOURCE_STATUSES = Object.freeze(["PUBLISHED_CURRENT", "PREVIOUS_RELEASE_STILL_CURRENT"]);

/** Business days in `(from, to]`. Weekends are skipped; exchange holidays are the engine's business, not this count. */
function businessDaysBetween(from, to) {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  let days = 0;
  for (let cursor = start + 86400000; cursor <= end; cursor += 86400000) {
    const weekday = new Date(cursor).getUTCDay();
    if (weekday !== 0 && weekday !== 6) days += 1;
  }
  return days;
}

/** Why one frame row is not eligible, or null when it is. */
function ineligibilityOf(row) {
  if (!row.usable) return "the stored component is not complete, so no value may be carried";
  if (!row.engine_input_key) return "the adapter maps no engine input for this component";
  if (!row.observation_date) return "the stored package records no source observation date";
  if (!(String(row.observation_date) < String(row.session_date))) {
    return `the stored observation is dated ${row.observation_date}, not before the ${row.session_date} session`;
  }
  if (!ELIGIBLE_SOURCE_STATUSES.includes(String(row.source_status))) {
    return `the stored source status is ${row.source_status || "not reported"}, which is not a published release`;
  }
  return null;
}

/** The sessions that may reach the engine, each with its rows and its own ineligibility reasons. */
function eligibleSessions(adaptation) {
  const frame = (adaptation && adaptation.frame) || [];
  const bySession = new Map();
  for (const row of frame) {
    const entry = bySession.get(row.session_date) || { session_date: row.session_date, rows: [], reasons: [] };
    const why = ineligibilityOf(row);
    if (why) entry.reasons.push({ input_key: row.engine_input_key || row.input_key, why });
    entry.rows.push(row);
    bySession.set(row.session_date, entry);
  }
  return [...bySession.values()]
    .sort((a, b) => (a.session_date < b.session_date ? -1 : 1))
    .map((entry) => ({ ...entry, eligible: entry.reasons.length === 0 && entry.rows.length > 0 }));
}

/** The session object the engine's access layer reads: staged inputs, print dates and ages, nothing invented. */
function sessionFor(entry) {
  const cutoff = entry.rows[0].session_cutoff_at_utc || null;
  const savedInputs = {};
  const meta = [];
  for (const row of entry.rows) {
    savedInputs[row.engine_input_key] = row.value;
    meta.push([
      row.engine_input_key,
      row.observation_date,
      businessDaysBetween(row.observation_date, row.session_date),
      0,
    ]);
  }
  const endpoint = entry.rows[0].session_endpoint_at_utc ||
    (cutoff ? new Date(Date.parse(cutoff) + 86400000).toISOString() : null);
  return {
    date: entry.session_date,
    cutoff_at_utc: cutoff,
    endpoint_at_utc: endpoint,
    window_hours: 24,
    split: "development",
    saved_inputs: savedInputs,
    audit_values: {},
    input_meta: meta,
  };
}

/** Every factor verdict that reads one consumed input, read back from the engine's own access record. */
function readingsOf(decision, engineInputKey) {
  const access = decision.access || null;
  const readings = [];
  for (const factor of (access && access.factors) || []) {
    for (const input of factor.inputs || []) {
      if (input.key !== engineInputKey) continue;
      readings.push({
        factor_id: factor.id,
        factor_state: factor.state,
        may_vote: factor.may_vote,
        factor_reason: factor.reason,
        value: input.value,
        print_date: input.print_date,
        staleness_business_days: input.staleness_business_days,
        max_age_business_days: input.max_age_business_days,
        state: input.state,
      });
    }
  }
  return readings;
}

/** The first factor verdict for one consumed input, or null when the book does not read it. */
function readingOf(decision, engineInputKey) {
  const readings = readingsOf(decision, engineInputKey);
  return readings.length ? readings[0] : null;
}

/**
 * Run the engine over the eligible sessions of a development frame.
 *
 * @param {object} inputs `adaptation` is the adapter record, `contract` the input contract the coverage is
 *   measured against, `engine` the published engine artefact whose version is quoted alongside.
 * @returns {object} the dataset identity, one decision record per session, the coverage actually reached and the
 *   checks that hold it together.
 */
function consumeEligibleDevelopmentDataset({ adaptation, contract, engine = null } = {}) {
  const sessions = eligibleSessions(adaptation);
  const eligible = sessions.filter((entry) => entry.eligible);
  const decisions = [];

  for (const entry of eligible) {
    const session = sessionFor(entry);
    const decision = engineV1.decide({
      date: entry.session_date,
      cutoff_at_utc: session.cutoff_at_utc,
      votes: {},
      gateOpen: null,
      gateStatus: "closed",
      session,
      source: "development",
    });
    const checkMap = {};
    for (const check of decision.checks) checkMap[check.id] = check.passed;
    const engineInputKey = entry.rows[0].engine_input_key;
    decisions.push({
      session_date: entry.session_date,
      cutoff_at_utc: decision.cutoff_at_utc,
      input_key: engineInputKey,
      stored_value: entry.rows[0].value,
      stored_observation_date: entry.rows[0].observation_date,
      stored_source_status: entry.rows[0].source_status,
      package_version: entry.rows[0].package_version,
      package_digest: entry.rows[0].content_sha256,
      engine_version: decision.version,
      outcome: decision.outcome,
      direction: decision.direction,
      band: decision.band,
      checks: checkMap,
      readings: readingsOf(decision, engineInputKey),
      reading: readingOf(decision, engineInputKey),
      blockers: (decision.blockers || []).map((blocker) => blocker.id || blocker),
      fired_rules: (decision.fired_rules || []).map((rule) => ({
        rule_id: rule.rule_id,
        kind: rule.kind,
        reason: rule.reason,
      })),
    });
  }

  const outcomes = { allowed: 0, blocked: 0, abstained: 0 };
  for (const decision of decisions) outcomes[decision.outcome] = (outcomes[decision.outcome] || 0) + 1;
  const factorStates = {};
  for (const decision of decisions) {
    const state = decision.reading ? decision.reading.factor_state : "no reading";
    factorStates[state] = (factorStates[state] || 0) + 1;
  }
  const declaredInputs = ((contract && contract.h1_inputs) || []).length;
  const consumedInputs = [...new Set(decisions.map((decision) => decision.input_key))];
  const consumedRows = ((adaptation && adaptation.frame) || []).filter((row) =>
    consumedInputs.includes(row.engine_input_key)
  );

  const dataset = {
    id: "usd-l1-gatherer-development-dataset-v1",
    version: `${consumedInputs.length}-input-${eligible.length}-session-development`,
    label: "development dataset: stored component packages, read by the adapter, consumed by the engine",
    sessions: eligible.map((entry) => entry.session_date),
    input_keys: consumedInputs,
    series: [...new Set(consumedRows.map((row) => row.series))],
    package_versions: [...new Set(consumedRows.map((row) => row.package_version))].sort((a, b) => a - b),
    content_digests: [...new Set(consumedRows.map((row) => row.content_sha256))].sort(),
    source_manifest_id: (adaptation && adaptation.source && adaptation.source.manifest_id) || null,
    observed_at: (adaptation && adaptation.source && adaptation.source.observed_at) || null,
  };

  const checks = {
    results: [
      {
        check: "every eligible session reached the engine",
        holds: decisions.length === eligible.length && decisions.length > 0,
        detail: `${decisions.length} decision(s) for ${eligible.length} eligible session(s) of ${sessions.length} stored session(s)`,
      },
      {
        check: "the engine names its own version on every decision",
        holds: decisions.every((decision) => decision.engine_version === engineV1.VERSION),
        detail: `${engineV1.VERSION} · book ${engineV1.BOOK_VERSION} · decisions ${engineV1.DECISION_VERSION}`,
      },
      {
        check: "the engine's cutoff check passed on every session consumed",
        holds: decisions.every((decision) => decision.checks.E1 === true),
        detail:
          decisions
            .filter((decision) => decision.checks.E1 !== true)
            .map((decision) => decision.session_date)
            .join(", ") || "no reading was stamped after its cutoff",
      },
      {
        check: "the engine read the stored value, not a substitute",
        holds: decisions.every((decision) => decision.reading && decision.reading.value === decision.stored_value),
        detail: `${decisions.filter((decision) => decision.reading).length} stored reading(s) appear in the engine's access record with their print dates`,
      },
      {
        check: "the dataset is labelled a development run with incomplete model coverage",
        holds: dataset.input_keys.length < declaredInputs,
        detail: `${dataset.input_keys.length} of ${declaredInputs} declared H1 input(s) consumed; no label, no score`,
      },
      {
        check: "every refusal names the rule that refused it",
        holds: decisions.every((decision) => decision.outcome !== "blocked" || decision.fired_rules.length > 0),
        detail: `${outcomes.blocked} blocked session(s), each with a fired rule`,
      },
    ],
  };
  checks.ok = checks.results.every((entry) => entry.holds);
  checks.status = checks.ok ? "PASS" : "FAIL";
  checks.failed = checks.results.filter((entry) => !entry.holds).map((entry) => entry.check);

  return {
    schema_version: SCHEMA_VERSION,
    label: "the actual engine consuming the development dataset, recorded per session",
    development: true,
    read_only: true,
    engine: {
      module: "backtester/lib/usd_layer1_backtester/engine_v1.js",
      version: engineV1.VERSION,
      book_version: engineV1.BOOK_VERSION,
      decision_version: engineV1.DECISION_VERSION,
      interface_version: engineV1.INTERFACE_VERSION,
      published_artefact_version: (engine && engine.engine_version) || null,
      called_as: "engine_v1.decide({ date, cutoff_at_utc, votes, gateOpen, session, source })",
    },
    dataset,
    model_coverage: {
      inputs_declared: declaredInputs,
      inputs_consumed: dataset.input_keys.length,
      incomplete: dataset.input_keys.length < declaredInputs,
      label: `incomplete model coverage: ${dataset.input_keys.length} of ${declaredInputs} declared H1 inputs, no label and no score`,
      rule: "a morning is covered by the model only when every declared input is eligible together; this run covers one input",
    },
    run: {
      sessions_seen: sessions.length,
      sessions_eligible: eligible.length,
      sessions_consumed: decisions.length,
      readings_consumed: decisions.filter((decision) => decision.reading).length,
      outcomes,
      factor_states: factorStates,
      first_session: decisions.length ? decisions[0].session_date : null,
      last_session: decisions.length ? decisions[decisions.length - 1].session_date : null,
    },
    decisions,
    ineligible: sessions
      .filter((entry) => !entry.eligible)
      .map((entry) => ({ session_date: entry.session_date, reasons: entry.reasons })),
    checks,
  };
}

module.exports = {
  SCHEMA_VERSION,
  ELIGIBLE_SOURCE_STATUSES,
  businessDaysBetween,
  ineligibilityOf,
  eligibleSessions,
  sessionFor,
  readingOf,
  readingsOf,
  consumeEligibleDevelopmentDataset,
};
