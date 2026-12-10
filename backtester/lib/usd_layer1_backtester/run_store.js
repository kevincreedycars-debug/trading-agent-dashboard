"use strict";

/**
 * Saved, reopenable run records for the USD Layer 1 backtest controller (research only).
 *
 * The controller is a pure function: dataset in, decisions out. A *run* is the thing around it - the selection
 * that was bound before anything computed, the progress a reader can watch, the state the run ended in, and the
 * record that survives so the result can be reopened later. This file is that seam and nothing more: it does not
 * decide a morning, score a market or invent a rule. Every decision below comes from
 * `backtest_controller.runBacktest`, called once per trading day so progress and cancellation are facts rather
 * than estimates.
 *
 * Four constraints are enforced here rather than left to a caller:
 *   - Identity is bound before execution. `run_id` is a digest of the identity - asset, backtest, model and
 *     version, requirement set and version, dataset digest, period, validation mode, test modules - so two runs
 *     that name the same thing carry the same id, and two runs that differ anywhere cannot.
 *   - A run cannot be retargeted. The adapter and the dataset are held by the run, not looked up again per
 *     morning, so a dashboard selection that moves mid-run changes nothing. Reopening a record under another
 *     backtest is refused rather than relabelled.
 *   - Incompatible pairs are refused before execution, with no progress event and no decision.
 *   - Nothing here publishes. A record carries `scoring: { claim: "proxy", published: false }` and a label
 *     saying the result is not evidence; there is no argument that turns that off.
 */

const fs = require("node:fs");
const path = require("node:path");

const controller = require("./backtest_controller");
const contracts = require("./contracts");
const registry = require("./model_registry");
const { sha256, stableStringify } = require("../../../lib/layer1_backtesting/engine");
const reclaim = require("../../../lib/layer1_backtesting/l2l_reclaim");

const RUN_RECORD_VERSION = "usd-l1-backtest-run-record-v1";
const RUN_IDENTITY_VERSION = "usd-l1-backtest-run-identity-v1";
const ROOT = path.resolve(__dirname, "..", "..", "..");
const DEFAULT_RUN_DIR = path.join("backtester", "fixtures", "engine-demo", "runs");
const CLAIMS = Object.freeze(["proxy"]);

const EXCLUDED_FROM = Object.freeze([
  "production_readiness",
  "collection_coverage",
  "historical_performance"
]);

/** A refusal happens before execution and says which pair was wrong, not that something went wrong. */
class RunRefused extends Error {
  constructor(problems, { code = "run_refused", stage = "pre_execution", detail = null } = {}) {
    const list = (Array.isArray(problems) ? problems : [problems]).filter(Boolean);
    super(`run refused before execution: ${list[0] || "no reason given"}`);
    this.name = "RunRefused";
    this.code = code;
    this.stage = stage;
    this.problems = list;
    this.detail = detail;
  }
}

function clone(value) {
  return JSON.parse(JSON.stringify(value === undefined ? null : value));
}

function displayPath(filePath) {
  if (!filePath) return null;
  const relative = path.relative(ROOT, filePath);
  return relative.startsWith("..") || path.isAbsolute(relative) ? filePath : relative.split(path.sep).join("/");
}

function resolvePath(root, relativeOrAbsolute) {
  return path.isAbsolute(relativeOrAbsolute) ? relativeOrAbsolute : path.resolve(root, relativeOrAbsolute);
}

/** The market definitions a dataset declares, or the committed four when it carries no matrix. */
function marketCatalog(dataset) {
  return controller.marketDefinitionsFromDataset(dataset) || contracts.MARKETS;
}

/** The dates a run will read, in the order the caller asked for them. */
function runDates(dataset, { dates = null, from = null, to = null } = {}) {
  if (!dataset || !Array.isArray(dataset.sessions)) return [];
  if (Array.isArray(dates) && dates.length > 0) return dates.slice();
  return controller.lookbackDates(dataset, { from, to });
}

function periodOf(dates) {
  return {
    from: dates.length ? dates[0] : null,
    to: dates.length ? dates[dates.length - 1] : null,
    trading_days: dates.length,
    dates: dates.slice()
  };
}

/**
 * What the run actually read: the selected morning snapshots, digested.
 *
 * The dataset's path and version are not enough - a file can be rebuilt under the same name. The digest covers
 * the values, cutoffs, outcomes and input metadata of exactly the mornings in the period, so a run's identity
 * says which mornings it saw rather than which file it opened.
 */
function datasetDigest(dataset, dates) {
  const sessions = Array.isArray(dataset && dataset.sessions) ? dataset.sessions : [];
  const byDate = new Map(sessions.map((session) => [session && session.date, session]));
  const snapshot = dates.map((date) => {
    const session = byDate.get(date);
    if (!session) return { date, present: false };
    return {
      date,
      present: true,
      cutoff_at_utc: session.cutoff_at_utc || null,
      saved_inputs: session.saved_inputs || null,
      outcomes: session.outcomes || null,
      input_meta: session.input_meta || null
    };
  });
  const payload = {
    dataset: dataset && dataset.schema_version ? dataset.schema_version : null,
    run_version: dataset && dataset.run ? dataset.run.run_version || null : null,
    snapshot
  };
  // A declared accounting policy prices the run's money, so it is part of what the run read. It is added only when
  // the dataset declares one, which keeps every committed record's digest - and therefore its run id - unchanged.
  if (dataset && dataset.accounting) payload.accounting = dataset.accounting;
  return sha256(stableStringify(payload));
}


/**
 * The parts of a dataset a run *executes over* rather than reads as an outcome: the tape it walks, the ladder it
 * arms at, the grid point, the setup declaration and the per-market arming scope.
 *
 * They are named here rather than hashed wholesale because a session also carries prose (`note`) and the run's identity
 * should not change when a comment does. Any field a fixture adds under one of these names is covered automatically.
 *
 * `market_matrix` is deliberately not one of them: it names which markets a backtest *reports*, while the values each
 * market's path is computed from are the tape, the ladder, the point and the setup declaration below. Binding the
 * matrix would change the identity of every committed demonstration record without covering a single value a rule
 * reads, and the record's own per-market results - which the reopen reconciles - are what a matrix change shows up in.
 */
const EXECUTION_INPUT_KEYS = Object.freeze([
  "trade_paths",
  "trade_path_levels",
  "tape",
  "tape_5m",
  "levels",
  "setup",
  "arming",
  "point",
  "reclaim_lines"
]);

/** The execution inputs for exactly the run's mornings, or null when the dataset declares none. */
function executionInputs(dataset, dates) {
  const picked = (source) => {
    if (!source || typeof source !== "object") return null;
    const out = {};
    let any = false;
    for (const key of EXECUTION_INPUT_KEYS) {
      if (source[key] !== undefined) {
        out[key] = source[key];
        any = true;
      }
    }
    return any ? out : null;
  };
  const sessions = Array.isArray(dataset && dataset.sessions) ? dataset.sessions : [];
  const byDate = new Map(sessions.map((session) => [session && session.date, session]));
  const snapshot = (Array.isArray(dates) ? dates : []).map((date) => {
    const session = byDate.get(date);
    return { date, inputs: session ? picked(session) : null };
  });
  const top = picked(dataset);
  if (!top && snapshot.every((entry) => entry.inputs === null)) return null;
  return {
    dataset: dataset && dataset.schema_version ? dataset.schema_version : null,
    top,
    snapshot
  };
}

/**
 * What a run *executed over*, digested.
 *
 * `datasetDigest` covers the mornings' cutoffs, saved inputs, outcomes and input metadata - everything the model is
 * fed. It does not cover the tape a path rule walks, the ladder it arms at or the setup geometry it trades, because
 * those are not inputs to the outcome score. A run whose tape changed underneath it is still a different run, so the
 * execution inputs get their own digest and their own identity field. A dataset with none gets `null`, adds no field
 * and keeps its published identity byte for byte.
 */
function executionDigest(dataset, dates) {
  const inputs = executionInputs(dataset, dates);
  return inputs === null ? null : sha256(stableStringify(inputs));
}

/**
 * Refuse a pair before anything is executed.
 *
 * Each line names the fact that failed, because the point of the gate is that a wrong pairing is never
 * discovered halfway through a run and then explained away in a caption.
 */
function refusalProblems({
  dataset,
  adapter,
  backtest = null,
  validationMode = "structural",
  claim = "proxy",
  testModules: requestedTests = null,
  arming = null
} = {}) {
  const problems = [];
  if (!dataset || typeof dataset !== "object") {
    return ["no dataset object was supplied"];
  }
  if (!Array.isArray(dataset.sessions)) problems.push("the dataset carries no sessions array");
  // What the call is scored against is part of the pairing, not a detail of execution: a second currency that declares
  // no matrix would otherwise be scored against the committed USD markets without anything saying so. The same holds
  // for the session it is cut off in - a currency whose mornings were resolved by the London contract would be a
  // different run from the one its dataset describes.
  for (const problem of controller.datasetMarketProblems(dataset)) problems.push(problem);
  for (const problem of controller.datasetSessionProblems(dataset)) problems.push(problem);
  const declaredBacktest = dataset.backtest && dataset.backtest.id ? String(dataset.backtest.id) : null;
  if (!declaredBacktest) {
    problems.push("the dataset declares no backtest id, so a run cannot name the backtest it belongs to");
  } else if (backtest && String(backtest) !== declaredBacktest) {
    problems.push(
      `the dataset belongs to backtest ${declaredBacktest}, not ${backtest}; a run is never relabelled onto ` +
        "another backtest"
    );
  }
  const contract = (adapter && adapter.dataset_contract) || null;
  if (contract && contract.backtest && declaredBacktest && contract.backtest !== declaredBacktest) {
    problems.push(
      `the model ${adapter.id} declares dataset backtest ${contract.backtest}, the dataset declares ${declaredBacktest}`
    );
  }
  const declaredModels = Array.isArray(dataset.models && dataset.models.selection)
    ? dataset.models.selection.map(String)
    : [];
  if (!adapter || !adapter.id) {
    problems.push("no Layer 1 adapter was supplied");
  } else if (!declaredModels.includes(String(adapter.id))) {
    problems.push(
      `the dataset declares the models [${declaredModels.join(", ") || "none"}]; ${adapter.id} is not one of them`
    );
  }
  if (contract && contract.synthetic === true && dataset.synthetic !== true) {
    problems.push(
      `the model ${adapter.id} may only run on a dataset labelled synthetic; ${dataset.schema_version || "this dataset"} is not`
    );
  }
  if (dataset.synthetic === true && adapter && adapter.fixtures !== true) {
    problems.push(
      `${adapter.id} is a research model and this dataset is synthetic; a synthetic fixture may only be scored by ` +
        "the fixture it declares"
    );
  }
  if (!CLAIMS.includes(claim)) {
    problems.push(
      `unknown scoring claim ${JSON.stringify(claim)}; this store records ${CLAIMS.join(", ")} measurements only ` +
        "and has no path that publishes a score"
    );
  }
  if (!controller.VALIDATION_MODES.includes(validationMode)) {
    problems.push(
      `unknown validation mode ${JSON.stringify(validationMode)}; expected one of ${controller.VALIDATION_MODES.join(", ")}`
    );
  }
  // An arming scope is a run-level configuration choice, not a dataset edit, so it is refused here rather than
  // defaulted or ignored: a scope the documented rule does not know, or one asked of a selection that runs no
  // documented rule, would otherwise change nothing while looking like it had.
  if (arming !== undefined && arming !== null && arming !== "") {
    const scope = String(arming);
    if (!reclaim.ARMING_MODES.includes(scope)) {
      problems.push(
        `unknown arming scope ${JSON.stringify(scope)}; expected one of ${reclaim.ARMING_MODES.join(", ")}`
      );
    } else {
      let selection = null;
      try {
        selection = controller.resolveTestModules(requestedTests);
      } catch (error) {
        // An unselectable module set is the controller's own refusal, reported with its own words when the run asks
        // to execute. This gate does not restate it, and does not claim to know which rules would have run.
        selection = null;
      }
      const documented = selection
        ? selection.some((module) => String(module.simulation || "").startsWith("documented_reclaim"))
        : null;
      if (documented === false) {
        problems.push(
          `an arming scope was named, but the selection runs no documented L2L rule; ${JSON.stringify(scope)} would ` +
            "change nothing, so the run is refused rather than labelled with a scope it did not use"
        );
      }
    }
  }
  return problems;
}

/** The identity a run is bound to before the first morning is read. */
function buildIdentity({
  dataset,
  datasetPath = null,
  adapter,
  validationMode = "structural",
  testModules = null,
  claim = "proxy",
  dates,
  arming = null
} = {}) {
  const contract = adapter.input_contract || null;
  const datasetBacktest = dataset.backtest || {};
  const datasetRequirements = dataset.requirements || {};
  const modules = controller.resolveTestModules(testModules);
  const configuration = {
    validation_mode: validationMode,
    test_modules: modules.map((module) => module.id),
    scoring: { claim, published: false }
  };
  // A declared session contract is bound into the identity, so two runs cut off at different local times cannot share
  // a run id even when they read the same mornings. A dataset that declares none keeps the committed 05:00 London
  // contract, and its identity is byte-identical to what it was before this field existed.
  const sessionDeclaration = controller.sessionContractFor(dataset);
  if (sessionDeclaration.declared) {
    configuration.session_contract = controller.sessionContractRecord(sessionDeclaration.contract);
  }
  // A run that declares how its money is converted is a different run from one that does not, so the policy is
  // bound here too. A dataset that declares none adds no field and keeps its published identity.
  if (dataset && dataset.accounting) configuration.accounting = dataset.accounting;
  // A run that names its arming scope is a different run from one that keeps the dataset's declaration, so the scope
  // is bound into the identity. A dataset's own `arming` is already part of the dataset digest, so it is not restated
  // here; a run that names none adds no field and keeps its published identity byte for byte.
  if (arming !== undefined && arming !== null && arming !== "") configuration.arming = String(arming);
  const identity = {
    schema_version: RUN_IDENTITY_VERSION,
    asset: dataset.asset || datasetBacktest.asset || null,
    backtest: {
      id: datasetBacktest.id || null,
      label: datasetBacktest.label || null,
      synthetic: dataset.synthetic === true,
      production: datasetBacktest.production === true
    },
    model: {
      id: adapter.id,
      identity: adapter.identity || adapter.version,
      label: adapter.label || null,
      version: adapter.version,
      role: adapter.role || null,
      kind: adapter.kind || null,
      fixture: adapter.fixtures === true,
      source: adapter.source || null
    },
    requirements: {
      id: datasetRequirements.id || null,
      version: datasetRequirements.version || null,
      contract_version: contract ? contract.contract_version || null : null,
      input_keys: Array.isArray(adapter.inputKeys) ? adapter.inputKeys.slice() : []
    },
    dataset: {
      path: datasetPath,
      digest: datasetDigest(dataset, dates),
      synthetic: dataset.synthetic === true,
      schema_version: dataset.schema_version || null,
      run_version: dataset.run ? dataset.run.run_version || null : null,
      generated_at: dataset.generated_at || null,
      sessions: Array.isArray(dataset.sessions) ? dataset.sessions.length : 0
    },
    period: periodOf(dates),
    configuration,
    code: {
      controller_version: controller.CONTROLLER_VERSION,
      registry_version: registry.REGISTRY_VERSION
    },
    labels: {
      synthetic: dataset.synthetic === true,
      research_only: true,
      excluded_from: EXCLUDED_FROM.slice()
    }
  };
  // A run whose tape, ladder or setup geometry differs is a different run even when the model was fed identical
  // outcomes, so those inputs are bound here. A dataset that declares none adds no field, which keeps every committed
  // identity - and every published run id - unchanged.
  const execution = executionDigest(dataset, dates);
  if (execution) identity.dataset.execution_digest = execution;
  // A run whose decisions came over a transport binds the transport contract - not its execution ids - into its
  // identity: the same workflow, model and request are the same run, while two executions of it are two facts a
  // reader can open. An adapter with no transport adds no field, so every committed identity is unchanged.
  if (adapter.transport_contract) identity.transport = adapter.transport_contract;
  return identity;
}

function runIdFor(identity) {
  return sha256(stableStringify(identity)).slice(0, 16);
}

function windowOf(decisions) {
  const dates = decisions.map((decision) => decision.date).filter(Boolean).sort();
  return {
    from: dates.length ? dates[0] : null,
    to: dates.length ? dates[dates.length - 1] : null,
    requested_dates: dates.length
  };
}


const SYNTHETIC_STATEMENT =
  "SYNTHETIC DEMONSTRATION - this result was produced from a labelled synthetic dataset by a registered test " +
  "fixture. It illustrates that the engine runs end to end; it is not evidence about the USD model and is " +
  "excluded from production readiness, collection coverage and every historical performance claim.";

/**
 * Execute one run and return its record. Nothing is written here and no result is published.
 *
 * Each morning is one `runBacktest` call, so the per-day decision is the controller's own - including its
 * structural gate, its outcome scoring and its test-module accounting. The run adds only what the controller
 * deliberately does not own: the bound identity, the progress log and the state.
 */
function executeRun({
  dataset,
  datasetPath = null,
  backtest = null,
  adapter,
  dates = null,
  from = null,
  to = null,
  validationMode = "structural",
  testModules = null,
  claim = "proxy",
  onProgress = null,
  signal = null,
  arming = null
} = {}) {
  const problems = refusalProblems({ dataset, adapter, backtest, validationMode, claim, testModules, arming });
  const planned = runDates(dataset, { dates, from, to });
  if (problems.length === 0 && planned.length === 0) problems.push("the run selects no trading day");
  if (problems.length > 0) throw new RunRefused(problems);

  const identity = buildIdentity({
    dataset,
    datasetPath,
    adapter,
    validationMode,
    testModules,
    claim,
    dates: planned,
    arming
  });
  const runId = runIdFor(identity);
  const decisions = [];
  const events = [];
  let binding = null;
  let scoring = null;
  let cancelled = null;
  // The period account: one balance per selected test module, opened by the morning before and closed by the
  // morning after. `accounts` is what the controller is handed each morning; `segments` is the audit trail.
  let accounts = null;
  let accountingReference = null;
  const accountingModules = new Map();

  for (let index = 0; index < planned.length; index += 1) {
    if (signal && signal.aborted) {
      cancelled = { at_index: index, date: planned[index], completed: decisions.length, expected: planned.length };
      break;
    }
    const single = controller.runBacktest({
      dataset,
      datasetPath,
      adapter,
      dates: [planned[index]],
      validationMode,
      testModules,
      includeDecisions: true,
      accounts,
      arming
    });
    if (single.accounts_after) accounts = single.accounts_after;
    if (single.accounting) {
      accountingReference = accountingReference || single.accounting;
      for (const module of single.accounting.modules) {
        const record = accountingModules.get(module.module) || {
          module: module.module,
          simulation: module.simulation,
          monetary: module.monetary,
          segments: []
        };
        record.simulation = module.simulation;
        record.monetary = module.monetary;
        for (const segment of module.segments) record.segments.push(segment);
        accountingModules.set(module.module, record);
      }
    }
    if (!binding) {
      binding = {
        controller_version: single.controller_version,
        dataset: single.dataset,
        layer1: single.layer1,
        validation_mode: single.validation_mode,
        test_configuration: single.test_configuration
      };
      // The controller's own scoring claim travels with the report it was computed for. The store assembles the
      // saved result from the bound identity, so a claim dropped here would describe a proxy run as unscored. It is
      // kept once, on the result; the binding is the controller's own report and does not restate it.
      scoring = single.scoring;
    }
    const decision = single.decisions[0];
    decisions.push(decision);
    const event = {
      index,
      date: decision.date,
      status: decision.status,
      direction: decision.call ? decision.call.direction : null,
      completed: decisions.length,
      expected: planned.length
    };
    events.push(event);
    if (typeof onProgress === "function") onProgress(Object.assign({}, event));
  }

  const state = cancelled ? "cancelled" : "completed";
  const synthetic = identity.backtest.synthetic;
  const record = {
    schema_version: RUN_RECORD_VERSION,
    run_id: runId,
    identity,
    labels: {
      synthetic,
      research_only: true,
      statement: synthetic ? SYNTHETIC_STATEMENT : "Research only. Nothing here is published as evidence.",
      excluded_from: EXCLUDED_FROM.slice()
    },
    state,
    progress: { expected: planned.length, completed: decisions.length, events, cancelled },
    binding,
    result: null,
    decisions,
    decisions_complete: !cancelled,
    note: cancelled
      ? `the run was cancelled after ${decisions.length} of ${planned.length} trading days; the mornings that ran ` +
        "are kept, and no summary is published from a partial run"
      : `the run completed ${decisions.length} of ${planned.length} trading days`
  };
  if (!cancelled && binding) {
    record.result = Object.assign({}, binding, {
      scoring,
      window: windowOf(decisions),
      summary: controller.summarise(decisions, {
        markets: binding.test_configuration.scored_markets,
        catalog: marketCatalog(dataset)
      })
    });
  }
  // A run that walked no tape has no account and reports none, so a record whose selection asked for no path
  // rule keeps exactly the bytes it had before the account existed. A run that did walk one carries the period
  // account on its result, which is the thing a reopen and an analysis read back.
  const period = periodAccounting(accounts, accountingReference, accountingModules);
  if (period) {
    if (record.result) record.result.accounting = period;
    // A cancelled run keeps its (partial) period account beside its decisions: the mornings that ran are the
    // mornings that moved the balance, and dropping the account would lose the only record of them.
    record.accounting = period;
  }
  return record;
}

/**
 * The period account of a run, assembled from the segments its mornings produced.
 *
 * Each module's closing state is the state the *last* morning left behind - that is the balance the next
 * morning would open with, and the one a reader should read as "where this run ended". Nothing is recomputed:
 * the numbers are the ones `accountFor` returned, in the order the mornings ran.
 */
function periodAccounting(accounts, reference, modules) {
  if (!accounts || Object.keys(accounts).length === 0 || !reference) return null;
  return {
    policy: reference.policy,
    currency: reference.currency,
    cost_model: reference.cost_model,
    modules: Array.from(modules.values()).map((module) => {
      const refused = module.monetary && module.monetary.status === "refused";
      const closing = accounts[module.module] || null;
      // A refused period states no closing balance, because the balance it would state was never measured.
      const conversions = [];
      for (const segment of module.segments) {
        for (const conversion of segment.conversions || []) {
          if (!conversions.some((entry) => entry.key === conversion.key)) conversions.push(conversion);
        }
      }
      return {
        module: module.module,
        simulation: module.simulation,
        mornings: module.segments.length,
        opening_balance: module.segments.length ? module.segments[0].opening_equity : null,
        closing_equity: refused ? null : closing ? closing.equity : null,
        closing,
        monetary: {
          status: refused ? "refused" : "stated",
          currency: reference.currency,
          conversions,
          reasons: module.monetary ? module.monetary.reasons : []
        },
        segments: module.segments
      };
    }),
    statement:
      "One account per selected test module, carried from the run's first morning to its last: sizing is 1% of " +
      "the running balance, the drawdown is measured from that balance's own peak, and every trade's money is " +
      "converted into the account's currency at the rate declared for it. Two modules never share a balance."
  };
}


/**
 * Write the record atomically, so an interrupted save cannot leave a half-written result.
 *
 * A record's id is its *identity* - asset, backtest, model, dataset digest, period, validation mode, test selection -
 * and deliberately not the state it ended in. A cancelled run and a completed run of the same declaration therefore
 * share one id, and saving the second over the first would destroy the only copy of a partial result a reader may
 * have analysed. So a save that would replace a record in a different state is refused, naming both states and what
 * to do about it; a save of the same state over itself is allowed, because a deterministic re-run writes the same
 * bytes.
 */
function saveRunRecord(record, { root = ROOT, runDir = DEFAULT_RUN_DIR, file = null } = {}) {
  if (!record || typeof record.run_id !== "string" || !record.run_id) {
    throw new Error("a record needs a run_id before it can be saved");
  }
  const target = file
    ? resolvePath(root, file)
    : path.join(resolvePath(root, runDir), `${record.run_id}.json`);
  if (fs.existsSync(target)) {
    let existing = null;
    try {
      existing = JSON.parse(fs.readFileSync(target, "utf8").replace(/^\uFEFF/, ""));
    } catch (error) {
      existing = null;
    }
    if (existing && existing.run_id === record.run_id && existing.state !== record.state) {
      throw new RunRefused(
        [
          `${displayPath(target)} already holds the ${existing.state} record of this run and this save would replace ` +
            `it with the ${record.state} one. A run's id is its identity, not its state, so both are the same run: ` +
            "save the second under another --run-dir or an explicit --save <path> so neither is lost"
        ],
        {
          code: "record_would_be_overwritten",
          stage: "save",
          detail: { run_id: record.run_id, stored: existing.state, incoming: record.state }
        }
      );
    }
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temporary = `${target}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  fs.renameSync(temporary, target);
  return displayPath(target);
}

/**
 * Why one morning got the call it got, read from the stored decision rather than from a re-run.
 *
 * A reader who reopens a saved result gets the same explanation the run wrote: the gate's verdict, the model's
 * own sentence, the inputs it named as missing and the per-market result it was scored against.
 */
function explanationFor(record, date) {
  const decisions = Array.isArray(record && record.decisions) ? record.decisions : [];
  const decision = decisions.find((entry) => entry && entry.date === date) || null;
  if (!decision) return null;
  const call = decision.call || {};
  const validation = decision.validation || {};
  const codes = (list) => (Array.isArray(list) ? list.map((entry) => (entry && entry.code) || String(entry)) : []);
  return {
    date,
    labelled: record.labels && record.labels.synthetic ? "synthetic" : "research",
    state: record.state,
    status: decision.status,
    model: decision.model,
    model_version: decision.model_version,
    direction: call.direction === undefined ? null : call.direction,
    conviction: call.conviction === undefined ? null : call.conviction,
    raw_score: call.raw_score === undefined ? null : call.raw_score,
    score_basis: call.score_basis || null,
    reason: call.reason || null,
    missing_inputs: Array.isArray(call.missing_inputs) ? call.missing_inputs.slice() : [],
    market_results: decision.results ? clone(decision.results) : null,
    outcomes: decision.outcomes ? clone(decision.outcomes) : null,
    validation: {
      mode: validation.mode || null,
      accepted: validation.accepted === true,
      structural_accepted: validation.structural_accepted === true,
      receipted_complete: Boolean(validation.receipted && validation.receipted.complete),
      reason_codes: codes(validation.reasons),
      warning_codes: codes(validation.warnings),
      inputs: validation.inputs ? clone(validation.inputs) : null
    },
    test_modules: decision.tests ? clone(decision.tests) : null
  };
}

/**
 * Reopen a saved result.
 *
 * The identity is recomputed from the record's own declaration, so an edited record fails instead of being
 * displayed. A record may only be opened under the backtest it was bound to; the caller cannot ask for it under
 * another one, which is the second half of "a dashboard selection cannot display these results under another
 * backtest".
 */
function openRunRecord({
  runId = null,
  file = null,
  root = ROOT,
  runDir = DEFAULT_RUN_DIR,
  backtest = null,
  dataset = null
} = {}) {
  if (!file && !runId) throw new Error("openRunRecord needs a run id or a record path");
  const target = file ? resolvePath(root, file) : path.join(resolvePath(root, runDir), `${runId}.json`);
  if (!fs.existsSync(target)) {
    throw new RunRefused([`no saved run record at ${displayPath(target)}`], { code: "record_missing", stage: "open" });
  }
  let record;
  try {
    record = JSON.parse(fs.readFileSync(target, "utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new RunRefused([`${displayPath(target)} is not readable JSON: ${error.message}`], {
      code: "record_unreadable",
      stage: "open"
    });
  }
  if (!record || record.schema_version !== RUN_RECORD_VERSION) {
    throw new RunRefused([`${displayPath(target)} is not a ${RUN_RECORD_VERSION} record`], {
      code: "record_schema",
      stage: "open"
    });
  }
  const problems = [];
  const recomputed = runIdFor(record.identity || {});
  if (recomputed !== record.run_id) {
    problems.push(`the record's identity digests to ${recomputed}, not ${record.run_id}; the saved run has been altered`);
  }
  if (backtest && record.identity.backtest.id !== String(backtest)) {
    problems.push(`this result belongs to ${record.identity.backtest.id}; it is never displayed under ${backtest}`);
  }
  if (problems.length > 0) {
    throw new RunRefused(problems, {
      code: "record_identity_mismatch",
      stage: "open",
      detail: { run_id: record.run_id }
    });
  }
  const digestMatches = dataset
    ? datasetDigest(dataset, record.identity.period.dates) === record.identity.dataset.digest
    : null;
  // The execution inputs are checked the same way, against the digest the record bound. A record published before
  // that field existed reports "not checked" (null) rather than a match it did not perform.
  const executionMatches =
    dataset && record.identity.dataset.execution_digest
      ? executionDigest(dataset, record.identity.period.dates) === record.identity.dataset.execution_digest
      : null;
  return {
    file: displayPath(target),
    run_id: record.run_id,
    state: record.state,
    identity: clone(record.identity),
    labels: clone(record.labels),
    progress: clone(record.progress),
    summary: record.result ? clone(record.result.summary) : null,
    result: record.result ? clone(record.result) : null,
    decisions: clone(record.decisions || []),
    reopen: {
      identity_reproduces: true,
      backtest: record.identity.backtest.id,
      model: record.identity.model.id,
      dataset_digest_matches: digestMatches,
      execution_digest_matches: executionMatches,
      complete: record.state === "completed" && record.decisions_complete === true
    },
    explanationFor: (date) => explanationFor(record, date)
  };
}

module.exports = {
  RUN_RECORD_VERSION,
  RUN_IDENTITY_VERSION,
  DEFAULT_RUN_DIR,
  EXCLUDED_FROM,
  CLAIMS,
  RunRefused,
  marketCatalog,
  runDates,
  periodOf,
  datasetDigest,
  executionDigest,
  executionInputs,
  refusalProblems,
  buildIdentity,
  runIdFor,
  executeRun,
  saveRunRecord,
  openRunRecord,
  explanationFor
};
