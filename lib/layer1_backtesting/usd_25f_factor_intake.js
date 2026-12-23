"use strict";

/**
 * The engine's intake for the 25 factors, over one sealed dataset version.
 *
 * The engine declares nine inputs (`USD-L1-25F-H1-v0.1.0/inputs.json`); the 25 factors of the collection table each
 * name the declared inputs they read, and ten of them name none. This module joins the two over one verified dataset
 * version and answers, per declared input and per factor, what the engine's own validator made of the sealed bytes:
 *
 *   - every record goes through `input_preparation.validateBundle` against the declared contract, so a bundle that
 *     names another source, instrument or transform, or that carries a malformed operand, is refused whole;
 *   - every morning goes through `input_validation.evaluateCell`, the same rung ladder the published input status
 *     uses, so an eligible morning is one the engine would accept and a blocked one names its first failed rung;
 *   - a factor with declared inputs reports how many of the 521 mornings carry every input it names; a factor with
 *     none reports the observations it lacks rather than a zero;
 *   - nothing is filled, defaulted, interpolated or carried forward: a blocked cell carries no value and the model
 *     adapter (`backtester/lib/usd_layer1_backtester/twenty_five_factor_h1`) sees the key as missing.
 *
 * The declarations are read from the published input status (`data/usd-layer1-backtester/input-status-v1.json`)
 * with amendment H1-A04 applied to the calendar, so the contract the engine validates against is the contract the
 * repository already publishes - not a second copy of it. No rule is approved, no morning is scored and no backtest
 * runs here.
 */

const preparation = require("./input_preparation");
const validation = require("./input_validation");
const calendarAmendment = require("./usd_25f_calendar_contract_amendment");
const adapter = require("../../backtester/lib/usd_layer1_backtester/twenty_five_factor_h1");

const SCHEMA_VERSION = "usd-l1-25f-factor-intake-v1";

/**
 * The declarations the engine validates against: the published status contract with H1-A04 applied to the calendar.
 *
 * @param {object} options
 * @param {object} options.status the published input status document
 * @returns {{inputs: object[], amendments: object[], factors: object[]}}
 */
function effectiveDeclarations({ status } = {}) {
  const inputs = ((status && status.contract && status.contract.inputs) || []).map((entry) =>
    entry.key === "calendar" ? calendarAmendment.amendedCalendarContract(entry) : { ...entry }
  );
  const amendments = inputs
    .filter((entry) => entry.amended)
    .map((entry) => ({ input: entry.key, id: entry.amended.id || null, version: entry.amended.version || null }));
  if (calendarAmendment.AMENDMENT && !amendments.some((row) => row.id === calendarAmendment.AMENDMENT.id)) {
    amendments.push({
      input: calendarAmendment.AMENDMENT.input,
      id: calendarAmendment.AMENDMENT.id,
      version: calendarAmendment.AMENDMENT.version,
    });
  }
  return { inputs, amendments, factors: (status && status.contract && status.contract.factors) || [] };
}

/** The normalised nine-input contract the validator reads, built from the published declarations. */
function contractFromStatus({ status } = {}) {
  const declarations = effectiveDeclarations({ status });
  const contract = preparation.normaliseContract({ inputs: declarations.inputs, factors: declarations.factors });
  contract.amendments = declarations.amendments;
  return contract;
}

/**
 * Validate the sealed bundles of one dataset version against the contract and evaluate every morning.
 *
 * @param {object} options
 * @param {object} options.contract normalised contract (`contractFromStatus`)
 * @param {object} options.dataset output of `usd_25f_versioned_dataset.loadSealedDataset`
 * @param {Array<object>} options.sessions session rows carrying `date` and `cutoff_at_utc`
 * @returns {object} `{ inputs, cells, records, sessions }`
 */
function evaluateDataset({ contract, dataset, sessions } = {}) {
  if (!contract || !Array.isArray(contract.inputs) || !contract.inputs.length) {
    throw new Error("factor intake: a normalised contract is required");
  }
  if (!Array.isArray(sessions) || !sessions.length) throw new Error("factor intake: sessions are required");
  const inputs = [];
  const cells = Object.create(null);
  const records = Object.create(null);

  for (const declared of contract.inputs) {
    const pkg = dataset && dataset.byInput ? dataset.byInput[declared.key] : null;
    const present = Boolean(pkg);
    const checked = present
      ? preparation.validateBundle(pkg.document, declared.key, declared, { file: pkg.path })
      : { valid: false, errors: [], records: new Map(), path: null };
    const bundleValid = present && checked.valid;
    records[declared.key] = checked.records;

    let eligible = 0;
    const codes = {};
    const eligibleDates = [];
    const cellsForInput = Object.create(null);
    for (const session of sessions) {
      const record = checked.records.get(session.date) || null;
      const cell = validation.evaluateCell({ contract: declared, session, record, bundleValid });
      cellsForInput[session.date] = cell;
      if (cell.eligible) {
        eligible += 1;
        eligibleDates.push(session.date);
      } else if (cell.code) {
        codes[cell.code] = (codes[cell.code] || 0) + 1;
      }
    }
    cells[declared.key] = cellsForInput;

    inputs.push({
      key: declared.key,
      label: declared.label,
      kind: declared.kind,
      source: declared.source,
      instrument: declared.instrument,
      transform: declared.transform,
      max_age_hours: declared.max_age_hours,
      freshness_rule: declared.freshness_rule ? declared.freshness_rule.rule_id : null,
      amended: declared.amended ? declared.amended.id || null : null,
      sessions: sessions.length,
      bundle_present: present,
      bundle_valid: bundleValid,
      bundle_errors: checked.errors || [],
      bundle_sha256: present ? pkg.sha256 : null,
      bundle_bytes: present ? pkg.bytes : null,
      records: checked.records.size,
      eligible,
      blocked: sessions.length - eligible,
      codes,
      first_eligible: eligibleDates.length ? eligibleDates[0] : null,
      last_eligible: eligibleDates.length ? eligibleDates[eligibleDates.length - 1] : null,
      eligible_dates: eligibleDates,
    });
  }

  return { inputs, cells, records, sessions };
}

/**
 * The 25 factors over one evaluated dataset: what the engine can receive for each, and what it still lacks.
 *
 * A factor with declared inputs reports the mornings on which every input it names is eligible. A factor that names
 * no declared input is reported as such with the observations it lacks - never as a zero and never as covered.
 *
 * @param {object} options
 * @param {object} options.table the committed 25-factor collection table
 * @param {object} options.evaluation output of `evaluateDataset`
 * @returns {object[]} one row per factor, in table order
 */
function factorRows({ table, evaluation } = {}) {
  const factors = (table && table.factors) || [];
  const inputsByKey = new Map((evaluation.inputs || []).map((input) => [input.key, input]));
  const sessions = evaluation.sessions || [];
  return factors.map((row) => {
    const required = row.required_data || {};
    const declared = Array.isArray(required.declared_inputs) ? required.declared_inputs.slice() : [];
    const base = {
      factor_id: row.factor_id,
      name: row.name,
      chain_id: row.chain_id || null,
      requirement: row.requirement
        ? {
            ids: (row.requirement.ids || []).slice(),
            state: row.requirement.state || null,
            register_status: row.requirement.register_status || null,
            collection_permitted: row.requirement.collection_permitted === true,
          }
        : null,
      declared_inputs: declared,
      model_inputs_read: Array.isArray(required.model_inputs_read) ? required.model_inputs_read.slice() : [],
      blocked_by: (row.gap && row.gap.blocked_by) || [],
      sessions_total: sessions.length,
    };
    if (!declared.length) {
      return {
        ...base,
        engine_state: "no_declared_input",
        lacks: Array.isArray(required.observation_ids) ? required.observation_ids.slice() : [],
        sessions_eligible: 0,
        sessions_not_eligible: sessions.length,
        per_input: [],
        missing_sessions_by_input: {},
      };
    }
    const perInput = declared.map((key) => {
      const input = inputsByKey.get(key) || null;
      return {
        input: key,
        bundle_present: Boolean(input && input.bundle_present),
        bundle_valid: Boolean(input && input.bundle_valid),
        eligible: input ? input.eligible : 0,
        blocked: input ? input.blocked : sessions.length,
        codes: input ? input.codes : {},
      };
    });
    let eligibleSessions = 0;
    const missingByInput = {};
    for (const session of sessions) {
      let ok = true;
      for (const key of declared) {
        const cell = evaluation.cells[key] ? evaluation.cells[key][session.date] : null;
        if (!(cell && cell.eligible === true)) {
          ok = false;
          missingByInput[key] = (missingByInput[key] || 0) + 1;
        }
      }
      if (ok) eligibleSessions += 1;
    }
    const state =
      eligibleSessions === sessions.length
        ? "input_eligible_every_session"
        : eligibleSessions > 0
          ? "partial"
          : "no_session_eligible";
    return {
      ...base,
      engine_state: state,
      lacks: [],
      sessions_eligible: eligibleSessions,
      sessions_not_eligible: sessions.length - eligibleSessions,
      per_input: perInput,
      missing_sessions_by_input: missingByInput,
    };
  });
}

/**
 * What the engine's own adapter resolves from one evaluated dataset, morning by morning.
 *
 * The values handed to `twenty_five_factor_h1.resolveInputs` are exactly the eligible cells: a blocked morning
 * contributes no key, so the adapter reports it missing. Nothing here calls the model's `decide` or `score`, reads
 * an outcome tape or writes a run.
 *
 * @param {object} options
 * @param {object} options.evaluation output of `evaluateDataset`
 * @returns {object} `{ declared_inputs, scoring_inputs, tally }`
 */
function modelRead({ evaluation } = {}) {
  const declaredKeys = adapter.INPUT_KEYS.slice();
  const scoringKeys = adapter.SCORING_KEYS.slice();
  const tally = {
    sessions: (evaluation.sessions || []).length,
    sessions_with_all_scoring_inputs: 0,
    sessions_with_all_declared_inputs: 0,
    missing_by_input: {},
    ready_dates: [],
  };
  for (const session of evaluation.sessions || []) {
    const values = {};
    for (const key of declaredKeys) {
      const cell = evaluation.cells[key] ? evaluation.cells[key][session.date] : null;
      if (cell && cell.eligible === true) values[key] = cell.value;
    }
    const resolved = adapter.resolveInputs(values);
    if (!scoringKeys.some((key) => resolved.missing.includes(key))) tally.sessions_with_all_scoring_inputs += 1;
    if (!resolved.missing.length) {
      tally.sessions_with_all_declared_inputs += 1;
      tally.ready_dates.push(session.date);
    }
    for (const key of resolved.missing) tally.missing_by_input[key] = (tally.missing_by_input[key] || 0) + 1;
  }
  return { model: adapter.KEY, version: adapter.VERSION, declared_inputs: declaredKeys, scoring_inputs: scoringKeys, tally };
}

module.exports = {
  SCHEMA_VERSION,
  adapter,
  effectiveDeclarations,
  contractFromStatus,
  evaluateDataset,
  factorRows,
  modelRead,
};
