"use strict";

/**
 * Reading a saved Layer 1 run - descriptively, and without recomputing anything.
 *
 * The engine can now run a currency from a declaration and save the result with its identity. What it could not do is
 * tell a reader what a saved result *contains*: which mornings were called, which were abstained, which markets were
 * evaluated, which test modules reached which state, why a morning was blocked, and whether the summary the run stored
 * still agrees with the decisions it stored next to it. Answering that by eye means re-reading eight decisions and
 * adding up four markets by hand, and answering it by re-running means reading a fresh answer instead of the saved one.
 *
 * So this file decomposes a record that already exists, and it obeys three rules:
 *
 *   - Nothing is recomputed. No call, no outcome and no score is recalculated. Each counter is a count of what the record
 *     carries, so a reader can check the arithmetic against the file.
 *   - The stored summary is carried verbatim and *cross-checked*, never repaired. `reconciliation` compares the counts
 *     decomposed from the decisions against the counts the run published. If they disagree, both are reported and the
 *     disagreement is named; the analysis does not decide which one is right. (The record's identity digest binds the
 *     dataset, the period and the configuration - not the decisions - so this cross-check is the only thing that would
 *     notice a decision edited afterwards.)
 *   - An abstention is not a miss and a blocked morning is not an abstention. A morning the gate blocked carries no market
 *     results at all, so it contributes no market counter; a morning that was allowed or abstained but called NO_CALL is
 *     counted as `no_call` per market, which is what the run itself counted. A decomposition that tallied every `results`
 *     value in the file would report hits for mornings the model never called.
 *
 * What this file is not: it is not a benchmark, a score, a verdict or a comparison against a baseline. It is an
 * inventory of one saved run. `compareRuns` compares two saved runs only when they read the same mornings under the same
 * backtest and the same test selection, and it says so in its own output rather than leaving a reader to assume it.
 *
 * Nothing here reads the network, collects a value, writes a feed or publishes a result.
 */

const runStore = require("../usd_layer1_backtester/run_store");

const ANALYSIS_VERSION = "layer1-engine-run-analysis-v1";
const COMPARISON_VERSION = "layer1-engine-run-comparison-v1";
const RECORD_SCHEMA = runStore.RUN_RECORD_VERSION;
const OUTCOMES = Object.freeze(["hit", "miss", "flat", "no_outcome"]);
const COUNTERS = Object.freeze(["hit", "miss", "flat", "no_outcome", "no_call"]);
const STATUSES = Object.freeze(["allowed", "abstained", "blocked"]);

/** A refused analysis or comparison: a list of facts, so a caller can see everything that is wrong at once. */
class AnalysisRefused extends Error {
  constructor(problems, { code = "analysis_refused", stage = "analysis", detail = null } = {}) {
    const list = (Array.isArray(problems) ? problems : [problems]).filter(Boolean);
    super(`run analysis refused: ${list[0] || "no reason given"}`);
    this.name = "AnalysisRefused";
    this.code = code;
    this.stage = stage;
    this.problems = list;
    this.detail = detail;
  }
}

function emptyCounters() {
  return { hit: 0, miss: 0, flat: 0, no_outcome: 0, no_call: 0 };
}

function emptyBucket(market) {
  return Object.assign({ market }, emptyCounters(), { unrecognised: 0 });
}

function addCounters(target, source) {
  for (const key of COUNTERS) target[key] += Number(source[key] || 0);
  return target;
}

function sortedEntries(map) {
  return Array.from(map.entries())
    .map(([key, count]) => ({ key, count }))
    .sort((left, right) => right.count - left.count || String(left.key).localeCompare(String(right.key)));
}

function sortedCounts(map) {
  const out = {};
  for (const [key, count] of Array.from(map.entries()).sort((left, right) => String(left[0]).localeCompare(String(right[0])))) {
    out[key] = count;
  }
  return out;
}

function bump(map, key, amount = 1) {
  map.set(key, (map.get(key) || 0) + amount);
}

/**
 * One saved record, decomposed.
 *
 * The argument is the record as `run_store` saved it (or as `openRunRecord` returned it). Nothing is fetched and nothing
 * is re-run: every figure below is a count of something already in the file, so the arithmetic can be checked by hand.
 */
function analyseRunRecord(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    throw new AnalysisRefused(["a run record must be an object"], { code: "record_invalid", stage: "read" });
  }
  if (record.schema_version !== RECORD_SCHEMA) {
    throw new AnalysisRefused(
      [
        `${JSON.stringify(record.schema_version === undefined ? null : record.schema_version)} is not a ` +
          `${RECORD_SCHEMA} record, so it is not a saved Layer 1 run and this analysis cannot describe it`
      ],
      { code: "record_foreign", stage: "read" }
    );
  }

  const identity = record.identity && typeof record.identity === "object" ? record.identity : {};
  const decisions = Array.isArray(record.decisions) ? record.decisions : [];
  const result = record.result && typeof record.result === "object" ? record.result : null;
  const summary = result && result.summary && typeof result.summary === "object" ? result.summary : null;

  const statuses = { allowed: 0, abstained: 0, blocked: 0, other: 0 };
  const markets = new Map();
  const days = [];
  const abstentionReasons = new Map();
  const missingInputs = new Map();
  const blockCodes = new Map();
  const moduleStates = new Map();
  const unrecognised = [];

  for (const decision of decisions) {
    const date = decision && decision.date ? String(decision.date) : null;
    const status = decision && typeof decision.status === "string" ? decision.status : "unknown";
    if (STATUSES.includes(status)) statuses[status] += 1;
    else statuses.other += 1;

    const call = decision && decision.call && typeof decision.call === "object" ? decision.call : {};
    const direction = call.direction === undefined || call.direction === null ? null : String(call.direction);
    const called = status === "allowed" && direction !== null && direction !== "NO_CALL";
    const results = decision && decision.results && typeof decision.results === "object" ? decision.results : null;

    const marketsOfDay = {};
    if (results) {
      for (const [market, stored] of Object.entries(results)) {
        if (!markets.has(market)) markets.set(market, emptyBucket(market));
        const bucket = markets.get(market);
        const value = stored === null || stored === undefined ? "no_outcome" : String(stored);
        if (!called) {
          // The gate let the morning through and the model declined: the run counted `no_call` here, not the market's
          // outcome, and so does this analysis.
          bucket.no_call += 1;
          marketsOfDay[market] = "no_call";
          continue;
        }
        if (OUTCOMES.includes(value)) {
          bucket[value] += 1;
        } else {
          bucket.unrecognised += 1;
          unrecognised.push({ date, market, result: value });
        }
        marketsOfDay[market] = value;
      }
    }

    const validation = decision && decision.validation && typeof decision.validation === "object" ? decision.validation : {};
    const reasons = Array.isArray(validation.reasons) ? validation.reasons : [];
    const codes = [];
    for (const reason of reasons) {
      const code = reason && typeof reason === "object" ? String(reason.code || reason.message || "unnamed") : String(reason);
      codes.push(code);
      if (status === "blocked") bump(blockCodes, code);
    }

    if (!called && (status === "abstained" || status === "allowed")) {
      const reason = call.reason ? String(call.reason) : "the record carries no abstention reason";
      bump(abstentionReasons, reason);
    }
    const missing = Array.isArray(call.missing_inputs) ? call.missing_inputs : [];
    for (const key of missing) bump(missingInputs, String(key));

    const states = decision && decision.tests && Array.isArray(decision.tests.states) ? decision.tests.states : [];
    const moduleStatesOfDay = {};
    for (const state of states) {
      const id = String(state && state.id ? state.id : "unnamed");
      if (!moduleStates.has(id)) {
        moduleStates.set(id, {
          id,
          ordinal: state && state.ordinal !== undefined ? state.ordinal : null,
          simulation: state && state.simulation ? String(state.simulation) : null,
          states: new Map(),
          markets: new Set(),
          reasons: new Map()
        });
      }
      const bucket = moduleStates.get(id);
      const name = String(state && state.state ? state.state : "unnamed");
      bump(bucket.states, name);
      for (const market of state && Array.isArray(state.markets) ? state.markets : []) bucket.markets.add(String(market));
      if (state && state.reason) bump(bucket.reasons, String(state.reason));
      moduleStatesOfDay[id] = name;
    }

    days.push({
      date,
      status,
      direction,
      conviction: call.conviction === undefined ? null : call.conviction,
      raw_score: call.raw_score === undefined ? null : call.raw_score,
      markets_scored: Object.keys(marketsOfDay).length,
      markets: marketsOfDay,
      cutoff_at_utc: validation.cutoff_at_utc ? String(validation.cutoff_at_utc) : null,
      contract_cutoff_at_utc: validation.contract_cutoff_at_utc ? String(validation.contract_cutoff_at_utc) : null,
      receipted_complete: validation.receipted ? validation.receipted.complete === true : null,
      warning_codes: Array.isArray(validation.warnings)
        ? validation.warnings.map((warning) => String(warning && warning.code ? warning.code : warning)).sort()
        : [],
      reason: call.reason ? String(call.reason) : null,
      missing_inputs: missing.map(String),
      blocked_codes: codes,
      module_states: moduleStatesOfDay
    });
  }

  const pooled = emptyCounters();
  for (const bucket of markets.values()) addCounters(pooled, bucket);

  const configuration = identity.configuration && typeof identity.configuration === "object" ? identity.configuration : {};
  const declaredModules = Array.isArray(configuration.test_modules) ? configuration.test_modules.map(String) : [];
  const moduleList = Array.from(moduleStates.values())
    .sort((left, right) => {
      const a = left.ordinal === null ? 99 : Number(left.ordinal);
      const b = right.ordinal === null ? 99 : Number(right.ordinal);
      return a - b || left.id.localeCompare(right.id);
    })
    .map((bucket) => ({
      id: bucket.id,
      ordinal: bucket.ordinal,
      simulation: bucket.simulation,
      states: sortedCounts(bucket.states),
      markets: Array.from(bucket.markets).sort(),
      reasons: sortedEntries(bucket.reasons)
    }));

  const labels = record.labels && typeof record.labels === "object" ? record.labels : null;
  const reconciliation = reconcileCounts({
    recorded: decisions.length,
    statuses,
    markets,
    pooled,
    blockCodes,
    stored: summary
      ? {
          sessions: summary.sessions,
          statuses: summary.statuses,
          markets: summary.markets,
          pooled: summary.pooled,
          blocked_reasons: summary.blocked_reasons
        }
      : null
  });

  const partial = record.state !== "completed" || record.decisions_complete === false;
  const notes = [
    "every count below was decomposed from the saved decisions; no call, outcome or score was recomputed, so the " +
      "arithmetic can be checked against the record by hand",
    "the run's own summary is carried verbatim under stored_summary and cross-checked under reconciliation; a " +
      "disagreement is reported, never repaired here",
    reconciliation.checked && reconciliation.matches
      ? "the decomposed counts agree with the summary the run published"
      : reconciliation.checked
        ? "the decomposed counts do not agree with the published summary; both are reported, and this analysis does " +
          "not decide which is right"
        : "the run published no summary, so there is nothing to cross-check: this is a partial run and its counts are " +
          "counts of the mornings it actually recorded"
  ];
  if (partial) {
    notes.push(
      `the run's state is ${JSON.stringify(record.state === undefined ? null : record.state)}` +
        (record.decisions_complete === false ? " and its decisions are marked incomplete" : "") +
        "; an analysis of a partial run is an analysis of the mornings it reached, not of the period it requested"
    );
  }
  if (labels && labels.synthetic === true) {
    notes.push(
      "synthetic demonstration: every figure describes a typed-in dataset, so none of it is evidence about any model, " +
        "any candidate or any historical performance"
    );
  }
  notes.push("descriptive only: this is not a benchmark, a score, a verdict or a comparison against a baseline");

  return {
    schema_version: ANALYSIS_VERSION,
    run_id: record.run_id === undefined ? null : record.run_id,
    state: record.state === undefined ? null : record.state,
    decisions_complete: record.decisions_complete === undefined ? null : record.decisions_complete,
    provenance: {
      record_schema_version: record.schema_version,
      asset: identity.asset === undefined ? null : identity.asset,
      backtest: identity.backtest
        ? {
            id: identity.backtest.id || null,
            label: identity.backtest.label || null,
            synthetic: identity.backtest.synthetic === true
          }
        : null,
      model: identity.model
        ? {
            id: identity.model.id || null,
            version: identity.model.version || null,
            identity: identity.model.identity || null,
            role: identity.model.role || null,
            fixture: identity.model.fixture === true,
            source: identity.model.source || null
          }
        : null,
      requirements: identity.requirements || null,
      dataset: identity.dataset || null,
      period: identity.period || null,
      configuration: {
        validation_mode: configuration.validation_mode === undefined ? null : configuration.validation_mode,
        test_modules: declaredModules,
        scoring: configuration.scoring || null
      },
      session_contract: configuration.session_contract || null,
      code: identity.code || null,
      scoring: result && result.scoring
        ? {
            claim: result.scoring.claim === undefined ? null : result.scoring.claim,
            published: result.scoring.published === true,
            reason: result.scoring.reason || null
          }
        : null,
      labels
    },
    sessions: {
      planned: identity.period && identity.period.trading_days !== undefined ? identity.period.trading_days : null,
      recorded: decisions.length,
      stored: summary && summary.sessions !== undefined ? summary.sessions : null,
      dates: days.map((day) => day.date)
    },
    statuses: {
      derived: Object.assign({}, statuses),
      stored: summary && summary.statuses && typeof summary.statuses === "object"
        ? Object.assign({}, summary.statuses)
        : null
    },
    markets: Array.from(markets.values())
      .sort((left, right) => String(left.market).localeCompare(String(right.market)))
      .map((bucket) => Object.assign({}, bucket)),
    pooled,
    participation: {
      stored: summary && summary.participation !== undefined ? summary.participation : null,
      note: "carried from the run; participation is the run's own figure and is not recomputed here"
    },
    validation: summary && summary.validation ? summary.validation : null,
    days,
    abstentions: {
      total: statuses.abstained,
      by_reason: sortedEntries(abstentionReasons),
      missing_inputs: sortedEntries(missingInputs)
    },
    blocks: {
      total: statuses.blocked,
      by_code: sortedEntries(blockCodes)
    },
    tests: {
      declared: declaredModules,
      defaulted: record.result && record.result.test_configuration && record.result.test_configuration.defaulted !== undefined
        ? record.result.test_configuration.defaulted === true
        : null,
      modules: moduleList,
      scored_markets: record.result && record.result.test_configuration && Array.isArray(record.result.test_configuration.scored_markets)
        ? record.result.test_configuration.scored_markets.map(String)
        : [],
      simulations: record.result && record.result.test_configuration && Array.isArray(record.result.test_configuration.simulations)
        ? record.result.test_configuration.simulations.map(String)
        : [],
      market_matrix: record.result && record.result.test_configuration && record.result.test_configuration.market_matrix
        ? record.result.test_configuration.market_matrix
        : null,
      unrecorded: declaredModules.filter((id) => !moduleStates.has(id))
    },
    reconciliation,
    unrecognised_results: unrecognised,
    stored_summary: summary,
    notes
  };
}

/**
 * Compare the counts decomposed from the decisions with the counts the run published.
 *
 * Nothing is repaired. `scored` is the one field whose definition the record does not state: across every market of both
 * committed demonstrations it equals `hit + miss`, so that is what is compared here - and the basis is reported next to
 * the result, because an analysis that silently invented a definition of a published field would be doing exactly what
 * this file refuses to do with a score.
 */
function reconcileCounts({ recorded, statuses, markets, pooled, blockCodes, stored }) {
  if (!stored) {
    return {
      checked: false,
      matches: null,
      mismatches: [],
      compared: [],
      not_compared: [
        "sessions, statuses, markets, pooled and blocked_reasons: the run published no summary to compare against"
      ],
      reason: "the run published no summary, so there are no stored counts to compare against"
    };
  }
  const mismatches = [];
  const compared = [];
  const compare = (scope, field, derived, storedValue) => {
    const expected = Number(storedValue === undefined || storedValue === null ? 0 : storedValue);
    const actual = Number(derived === undefined || derived === null ? 0 : derived);
    compared.push(`${scope}.${field}`);
    if (expected !== actual) mismatches.push({ scope, field, derived: actual, stored: expected });
  };

  if (stored.sessions !== undefined && stored.sessions !== null) compare("sessions", "recorded", recorded, stored.sessions);
  const storedStatuses = stored.statuses && typeof stored.statuses === "object" ? stored.statuses : {};
  for (const status of STATUSES) compare("statuses", status, statuses[status], storedStatuses[status]);

  const storedMarkets = stored.markets && typeof stored.markets === "object" ? stored.markets : {};
  for (const [market, counted] of markets) {
    const storedBucket = storedMarkets[market];
    if (!storedBucket) {
      mismatches.push({ scope: `market:${market}`, field: "presence", derived: 1, stored: 0 });
      continue;
    }
    for (const counter of COUNTERS) compare(`market:${market}`, counter, counted[counter], storedBucket[counter]);
    compare(`market:${market}`, "scored", counted.hit + counted.miss, storedBucket.scored);
  }
  for (const market of Object.keys(storedMarkets)) {
    if (!markets.has(market)) mismatches.push({ scope: `market:${market}`, field: "presence", derived: 0, stored: 1 });
  }

  for (const counter of COUNTERS) compare("pooled", counter, pooled[counter], stored.pooled ? stored.pooled[counter] : 0);
  compare("pooled", "scored", pooled.hit + pooled.miss, stored.pooled ? stored.pooled.scored : null);

  const storedBlocks = stored.blocked_reasons && typeof stored.blocked_reasons === "object" ? stored.blocked_reasons : {};
  for (const [code, count] of blockCodes) compare(`blocked:${code}`, "count", count, storedBlocks[code]);
  for (const code of Object.keys(storedBlocks)) {
    if (!blockCodes.has(code)) compare(`blocked:${code}`, "count", 0, storedBlocks[code]);
  }

  return {
    checked: true,
    matches: mismatches.length === 0,
    mismatches,
    compared,
    not_compared: [
      "accuracy and wilson_lower_95: derived statistics of the stored counts, not count-vs-decision facts, and the " +
        "analysis does not recompute a statistic",
      "participation, validation: carried verbatim, not recomputed"
    ],
    scored_basis: "scored is compared as hit + miss, which is what every market of the committed demonstrations implies"
  };
}

/**
 * Two saved runs, compared - only when the comparison can mean something.
 *
 * A difference between two runs is only about the runs if they read the same mornings, over the same dataset, under the
 * same backtest, with the same test selection and the same validation mode. Anything else is a difference between two
 * questions, so it is refused and the refusal names every way the two differ. The output says `not_a_benchmark: true` in
 * its own body rather than only in this comment: the same declaration run twice compares to zero deltas, and two
 * different models over the same mornings compare to a decomposition of two stored results, not to a verdict.
 */
function compareAnalyses(first, second) {
  if (!first || !second || typeof first !== "object" || typeof second !== "object") {
    throw new AnalysisRefused(["a comparison needs two analyses"], { code: "comparison_invalid", stage: "comparison" });
  }
  const problems = [];
  const left = first.provenance || {};
  const right = second.provenance || {};
  const leftConfig = left.configuration || {};
  const rightConfig = right.configuration || {};
  const leftBacktest = left.backtest ? left.backtest.id : null;
  const rightBacktest = right.backtest ? right.backtest.id : null;

  if (left.asset !== right.asset) {
    problems.push(`the runs are over different assets: ${left.asset || "(none)"} and ${right.asset || "(none)"}`);
  }
  if (leftBacktest !== rightBacktest) {
    problems.push(`the runs are under different backtests: ${leftBacktest} and ${rightBacktest}`);
  }
  const leftDigest = left.dataset ? left.dataset.digest : null;
  const rightDigest = right.dataset ? right.dataset.digest : null;
  if (leftDigest !== rightDigest) {
    problems.push(
      "the runs read different datasets (or one names no digest), so a difference between them could be the mornings " +
        "rather than the model"
    );
  }
  if (leftConfig.validation_mode !== rightConfig.validation_mode) {
    problems.push(
      `the runs used different validation modes: ${leftConfig.validation_mode} and ${rightConfig.validation_mode}`
    );
  }
  const leftTests = (leftConfig.test_modules || []).join(", ");
  const rightTests = (rightConfig.test_modules || []).join(", ");
  if (leftTests !== rightTests) {
    problems.push(`the runs asked different test selections: [${leftTests}] and [${rightTests}]`);
  }
  const leftDates = (first.sessions.dates || []).join(",");
  const rightDates = (second.sessions.dates || []).join(",");
  if (leftDates !== rightDates) {
    problems.push("the runs recorded different mornings, so they are not two readings of the same period");
  }
  if (!first.reconciliation.checked || !second.reconciliation.checked) {
    problems.push(
      "at least one run published no summary (it did not complete), and a partial run is not compared as if it were whole"
    );
  }
  if (problems.length > 0) {
    throw new AnalysisRefused(problems, {
      code: "runs_not_comparable",
      stage: "comparison",
      detail: { first: leftBacktest, second: rightBacktest }
    });
  }

  const marketNames = Array.from(
    new Set(first.markets.map((bucket) => bucket.market).concat(second.markets.map((bucket) => bucket.market)))
  ).sort();
  const perMarket = marketNames.map((market) => {
    const a = first.markets.find((bucket) => bucket.market === market) || null;
    const b = second.markets.find((bucket) => bucket.market === market) || null;
    const delta = {};
    for (const counter of COUNTERS) {
      delta[counter] = Number(b ? b[counter] : 0) - Number(a ? a[counter] : 0);
    }
    return {
      market,
      first: a ? Object.assign({}, a) : null,
      second: b ? Object.assign({}, b) : null,
      delta
    };
  });

  const pooledDelta = {};
  for (const counter of COUNTERS) {
    pooledDelta[counter] = Number(second.pooled[counter] || 0) - Number(first.pooled[counter] || 0);
  }

  const perDay = first.days.map((day, index) => {
    const other = second.days[index] || {};
    const changed = [];
    if (day.status !== other.status) changed.push("status");
    if (day.direction !== other.direction) changed.push("direction");
    if (JSON.stringify(day.markets) !== JSON.stringify(other.markets)) changed.push("markets");
    return {
      date: day.date,
      first: { status: day.status, direction: day.direction, markets: day.markets },
      second: {
        status: other.status === undefined ? null : other.status,
        direction: other.direction === undefined ? null : other.direction,
        markets: other.markets || null
      },
      changed
    };
  });

  const identical =
    perDay.every((day) => day.changed.length === 0) && Object.values(pooledDelta).every((value) => value === 0);

  return {
    schema_version: COMPARISON_VERSION,
    comparable: true,
    not_a_benchmark: true,
    basis: {
      asset: left.asset,
      backtest: leftBacktest,
      dataset_digest: leftDigest,
      dataset_path: left.dataset ? left.dataset.path : null,
      validation_mode: leftConfig.validation_mode,
      test_modules: leftConfig.test_modules || [],
      dates: first.sessions.dates || []
    },
    runs: {
      first: { run_id: first.run_id, model: left.model, state: first.state },
      second: { run_id: second.run_id, model: right.model, state: second.state }
    },
    labels: { first: left.labels, second: right.labels },
    identical,
    per_market: perMarket,
    pooled: { first: Object.assign({}, first.pooled), second: Object.assign({}, second.pooled), delta: pooledDelta },
    per_day: perDay,
    notes: [
      "both runs read the same mornings under the same backtest and the same test selection, which is why they are " +
        "compared at all",
      "the deltas are a decomposition of two stored results, not a verdict on either model",
      identical
        ? "the two runs are identical in every call, status and market result: this comparison is a determinism check"
        : "the two runs differ; the differences are listed per morning and per market and are not scored here",
      "descriptive only: this is not a benchmark, a significance test or a published figure"
    ]
  };
}

function compareRuns(first, second) {
  return compareAnalyses(analyseRunRecord(first), analyseRunRecord(second));
}

/**
 * Analyse a run that is already on disk, through the store's own reopen gate.
 *
 * The record is not read off the filesystem directly: it is opened by the store, so an unreadable file, an unknown
 * record version or a run whose identity no longer reproduces is refused before anything is counted. The reopened view
 * does not carry `schema_version` or `decisions_complete`, so the record handed to the analysis is rebuilt from the
 * fields the store does return - and the reopen result is attached to the provenance, so a reader can see that the run
 * was reopened rather than freshly run.
 */
function analyseSavedRun(options = {}) {
  const opened = runStore.openRunRecord(options);
  const record = {
    schema_version: RECORD_SCHEMA,
    run_id: opened.run_id,
    identity: opened.identity,
    labels: opened.labels,
    state: opened.state,
    result: opened.result,
    decisions: opened.decisions
  };
  const analysis = analyseRunRecord(record);
  analysis.provenance.reopened = {
    file: opened.file,
    identity_reproduces: opened.reopen ? opened.reopen.identity_reproduces === true : null,
    dataset_digest_matches: opened.reopen ? opened.reopen.dataset_digest_matches : null,
    complete: opened.reopen ? opened.reopen.complete === true : null
  };
  return analysis;
}

/** Compare two runs that are already on disk, each opened through the store's reopen gate. */
function compareSavedRuns(first = {}, second = {}) {
  return compareAnalyses(analyseSavedRun(first), analyseSavedRun(second));
}

module.exports = {
  ANALYSIS_VERSION,
  COMPARISON_VERSION,
  RECORD_SCHEMA,
  OUTCOMES,
  COUNTERS,
  STATUSES,
  AnalysisRefused,
  analyseRunRecord,
  analyseSavedRun,
  compareAnalyses,
  compareRuns,
  compareSavedRuns,
  reconcileCounts
};
