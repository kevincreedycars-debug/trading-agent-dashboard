"use strict";

/**
 * Reusable USD Layer 1 backtest controller (research only).
 *
 * The controller owns the order of a historical run: validate the morning, hand the saved values to one
 * Layer 1 adapter, then score the returned call against the session outcome. A Layer 1 adapter is any
 * object with an id, a version and an `evaluate({ date, values })` function, so the same controller runs the
 * current model, challenger v0, challenger v1 or a future book without changing the scoring code.
 *
 * Validation is deliberately independent of the model. `structural` accepts a morning whose date, cutoff
 * and saved values are internally consistent and whose stamped prints do not sit after the cutoff.
 * `receipted` is the stricter label the run artefact publishes as its clocked rung: every input a model
 * reads must carry a full timestamp before the cutoff. The committed run is structural on 725 of 725
 * mornings and receipted on 0, because most macro prints are saved with a date only. Both facts are kept
 * beside the result so a reader cannot mistake the looser gate for a provenance claim.
 *
 * Both labels are decided before the adapter is called: a morning the requested label refuses is written as
 * a refusal with no call of its own, so a refusal never carries a direction, conviction or score that would
 * have to be explained away afterwards.
 *
 * Nothing here reads the network, the warehouse, the dispatcher or a production path.
 */

// `node:fs` and `node:path` are taken where they are used, not here. The same file is bundled into the n8n Cloud
// runtime, which resolves only the modules it ships and has neither a filesystem nor `__dirname`; a candidate
// scoring claim reads the register, an ordinary run reads nothing, so loading them lazily keeps one source valid
// in both places instead of freezing the Cloud bundle on an older copy of this file.
const contracts = require("./contracts");
const registry = require("./model_registry");
const testModules = require("../../../lib/layer1_backtesting/test_modules");
const targetModel = require("../../../lib/layer1_backtesting/target_model_identity");
const { SESSION_CONTRACT, resolveSessionInContract } = require("../usd_session_engine_interface");

const CONTROLLER_VERSION = "usd-l1-backtest-controller-v1";
const VALIDATION_MODES = Object.freeze(["structural", "receipted"]);

/** Every key the current model can read from a saved morning. */
const CURRENT_INPUT_KEYS = registry.CURRENT_INPUT_KEYS;

function clone(value) {
  return JSON.parse(JSON.stringify(value === undefined ? null : value));
}

function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function round(value, decimals = 4) {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * The adapter view of a registry entry.
 *
 * The controller only needs this shape: an id, a label, a version, the keys it reads and an `evaluate`
 * function. Everything model-specific - the frozen rules, the score field, the input contract and the
 * fixture label - is owned by the registry entry and carried through unchanged.
 */
function adapterFor(modelEntry) {
  return Object.freeze({
    id: modelEntry.key,
    identity: modelEntry.identity,
    label: modelEntry.label,
    role: modelEntry.role,
    kind: modelEntry.kind,
    version: modelEntry.version,
    source: modelEntry.source,
    score_field: modelEntry.score_field,
    score_basis: modelEntry.score_basis,
    minimumInputs: modelEntry.minimum_inputs,
    inputKeys: modelEntry.input_keys,
    input_contract: modelEntry.input_contract,
    cloud: modelEntry.cloud,
    fixtures: modelEntry.fixtures,
    evaluate: modelEntry.evaluate
  });
}

/** The registered adapters, keyed by registry key. Callers may still pass their own adapter object. */
const LAYER1_ADAPTERS = Object.freeze(Object.fromEntries(
  registry.ENTRIES.map((modelEntry) => [modelEntry.key, adapterFor(modelEntry)])
));

const MODEL_IDS = registry.MODEL_IDS;

function resolveLayer1(modelOrAdapter = "current") {
  if (modelOrAdapter && typeof modelOrAdapter === "object") {
    assertLayer1Adapter(modelOrAdapter);
    return modelOrAdapter;
  }
  const modelEntry = registry.requireModel(modelOrAdapter);
  return LAYER1_ADAPTERS[modelEntry.key];
}

/** A caller may pass its own adapter; the controller only needs this shape and never fills a value for it. */
function assertLayer1Adapter(adapter) {
  const missing = [];
  if (typeof adapter.id !== "string" || !adapter.id.trim()) missing.push("id");
  if (typeof adapter.label !== "string" || !adapter.label.trim()) missing.push("label");
  if (typeof adapter.version !== "string" || !adapter.version.trim()) missing.push("version");
  if (typeof adapter.evaluate !== "function") missing.push("evaluate()");
  if (!Array.isArray(adapter.inputKeys) || adapter.inputKeys.some((key) => typeof key !== "string")) missing.push("inputKeys[]");
  if (missing.length > 0) {
    throw new Error(`Layer 1 adapter is missing ${missing.join(", ")}`);
  }
  return adapter;
}



function clone(value) {
  return JSON.parse(JSON.stringify(value === undefined ? null : value));
}

function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function round(value, decimals = 4) {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * The registered Layer 1 adapters live in model_registry.js; nothing model-specific is defined here.
 * minimumInputs is descriptive only: the models themselves decide whether to abstain, and the controller
 * keeps that decision rather than duplicating it.
 */


function parseIsoDate(text) {
  if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const ms = Date.parse(`${text}T00:00:00Z`);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString().slice(0, 10) === text ? ms : null;
}

function isWeekday(ms) {
  const day = new Date(ms).getUTCDay();
  return day >= 1 && day <= 5;
}

function cutoffFor(date, contract = SESSION_CONTRACT) {
  const ms = parseIsoDate(date);
  if (ms === null) return null;
  try {
    return resolveSessionInContract(ms, contract);
  } catch (error) {
    return { error: error.message };
  }
}

/**
 * The session contract a dataset runs under, and whether it declared one.
 *
 * A dataset that declares nothing keeps the committed 05:00 Europe/London contract, which is what every published
 * USD artefact was resolved under - so the default is not a guess, it is the interface's own contract. A dataset
 * that declares one is resolved from its own declaration, and `datasetSessionProblems` refuses a declaration that
 * cannot be resolved rather than falling back to London.
 */
function sessionContractFor(dataset) {
  const declared = dataset && typeof dataset === "object" ? dataset.session_contract : null;
  if (declared && typeof declared === "object") {
    return { contract: normaliseSessionContract(declared), declared: true };
  }
  return { contract: SESSION_CONTRACT, declared: false };
}

/** Only the fields the resolver reads, copied out so a declaration cannot smuggle a default past validation. */
function normaliseSessionContract(declared) {
  return {
    cutoff_local: declared.cutoff_local,
    cutoff_zone: declared.cutoff_zone,
    endpoint_local: declared.endpoint_local,
    endpoint_zone: declared.endpoint_zone,
    endpoint_day_offset: declared.endpoint_day_offset,
    nominal_hours: declared.nominal_hours,
    session_start_weekdays: Array.isArray(declared.session_start_weekdays)
      ? declared.session_start_weekdays.slice()
      : declared.session_start_weekdays,
    source: "dataset.session_contract"
  };
}

/** The fields a declared contract is read into a record under, so a saved run names the session it ran. */
function sessionContractRecord(contract) {
  return {
    cutoff_local: contract.cutoff_local,
    cutoff_zone: contract.cutoff_zone,
    endpoint_local: contract.endpoint_local,
    endpoint_zone: contract.endpoint_zone,
    endpoint_day_offset: contract.endpoint_day_offset === undefined ? 1 : contract.endpoint_day_offset,
    nominal_hours: contract.nominal_hours === undefined ? 24 : contract.nominal_hours,
    session_start_weekdays: Array.isArray(contract.session_start_weekdays) ? contract.session_start_weekdays.slice() : [],
    declared: true,
    source: "dataset.session_contract"
  };
}

/** The ordinary call record, with the raw score normalised across the three models. */
function normaliseCall(adapter, fresh) {
  const factorsLive = Array.isArray(fresh.factors)
    ? fresh.factors.filter((factor) => factor.signal && factor.signal !== "NEUTRAL").length
    : finite(fresh.factors_live)
      ? fresh.factors_live
      : null;
  const usesConviction = adapter.score_field === "conviction_raw"
    || (!adapter.score_field && adapter.id === "current");
  const rawScore = usesConviction
    ? (finite(fresh.conviction_raw) ? fresh.conviction_raw : null)
    : (finite(fresh.raw_score) ? fresh.raw_score : null);

  const call = {
    direction: fresh.direction === "BULLISH" || fresh.direction === "BEARISH" ? fresh.direction : "NO_CALL",
    direction_label: fresh.direction_label || fresh.direction || null,
    conviction: finite(fresh.conviction) ? fresh.conviction : null,
    raw_score: rawScore,
    score_basis: adapter.score_basis
      || (usesConviction ? "conviction_raw (0-100 model scale)" : "raw_score (net mechanism score)"),
    raw_score_detail: fresh.raw_score && typeof fresh.raw_score === "object" ? fresh.raw_score : null,
    factors_live: factorsLive,
    usable_mechanisms: finite(fresh.usable_mechanisms) ? fresh.usable_mechanisms : null,
    agreement: finite(fresh.agreement) ? fresh.agreement : null,
    participation: finite(fresh.participation) ? fresh.participation : null,
    missing_inputs: Array.isArray(fresh.missing_inputs) ? fresh.missing_inputs.slice() : [],
    reason: fresh.reason || null,
    model: fresh.model || adapter.id,
    version: fresh.version || adapter.version
  };
  // A decision that arrived over a transport names the executions that produced it. The field is added only when the
  // adapter supplies one, so every existing decision record (and every saved run's bytes) is unchanged.
  if (fresh.transport && typeof fresh.transport === "object") call.transport = fresh.transport;
  return call;
}

function issue(code, message, extra = {}) {
  return Object.assign({ code, message }, extra);
}


/**
 * Validate one morning without running a model.
 *
 * Hard reasons block the controller. Warnings describe what the model may have to abstain on and are kept
 * in the record. The receipted label is computed only from the inputs this adapter reads, so swapping the
 * adapter changes the label rather than the structural gate.
 */
function validateSnapshot(
  { date, cutoff_at_utc: cutoffAtUtc, values, input_meta: inputMeta, source_legend: sourceLegend } = {},
  adapter,
  sessionContract = SESSION_CONTRACT
) {
  const reasons = [];
  const warnings = [];
  const dateMs = parseIsoDate(date);
  if (dateMs === null) {
    reasons.push(issue("invalid_date", "date must be a real YYYY-MM-DD value"));
  } else if (!isWeekday(dateMs)) {
    reasons.push(issue("weekend_session", "date is not a Monday-to-Friday USD session"));
  }

  const resolved = dateMs === null ? null : cutoffFor(date, sessionContract);
  if (resolved && resolved.error) {
    reasons.push(issue("cutoff_unresolved", resolved.error));
  } else if (resolved) {
    if (!cutoffAtUtc) {
      reasons.push(issue("cutoff_missing", `session ${date} has no cutoff_at_utc`));
    } else {
      const declaredMs = Date.parse(cutoffAtUtc);
      if (!Number.isFinite(declaredMs)) {
        reasons.push(issue("cutoff_unparseable", `cutoff_at_utc is not a parseable instant: ${cutoffAtUtc}`));
      } else if (declaredMs !== Date.parse(resolved.cutoff_at_utc)) {
        // The sentence names the contract this morning was actually resolved under. The default contract keeps its
        // published wording so a USD refusal reads exactly as it always has.
        const contractLabel =
          sessionContract === SESSION_CONTRACT
            ? "05:00-London"
            : `${sessionContract.cutoff_local} ${sessionContract.cutoff_zone}`;
        reasons.push(issue(
          "cutoff_mismatch",
          `declared session cuts off at ${cutoffAtUtc}, the ${contractLabel} contract cuts off at ${resolved.cutoff_at_utc}`,
          { declared: cutoffAtUtc, resolved: resolved.cutoff_at_utc }
        ));
      }
    }
  }

  const saved = values && typeof values === "object" && !Array.isArray(values) ? values : null;
  if (!saved) {
    reasons.push(issue("snapshot_missing", "the morning has no saved_inputs/values object"));
  } else {
    const finiteKeys = Object.keys(saved).filter((key) => finite(saved[key]));
    if (finiteKeys.length === 0) {
      reasons.push(issue("snapshot_empty", "the morning has no finite saved value"));
    }
  }

  const metaEntries = Array.isArray(inputMeta) ? inputMeta : [];
  if (inputMeta !== undefined && inputMeta !== null && !Array.isArray(inputMeta)) {
    warnings.push(issue("input_meta_shape", "input_meta is not an array and was ignored"));
  }
  const meta = new Map();
  for (const entry of metaEntries) {
    if (!Array.isArray(entry) || typeof entry[0] !== "string") {
      warnings.push(issue("input_meta_entry", "an input_meta entry is not [key, print_date, staleness, source_index]"));
      continue;
    }
    const [key, observedAt, staleness, sourceIndex] = entry;
    const source = Array.isArray(sourceLegend) && Number.isInteger(sourceIndex) ? sourceLegend[sourceIndex] || null : null;
    meta.set(key, {
      key,
      observed_at: observedAt || null,
      staleness_business_days: finite(staleness) ? staleness : null,
      source_index: Number.isInteger(sourceIndex) ? sourceIndex : null,
      source
    });
  }

  const cutoffMs = cutoffAtUtc && Number.isFinite(Date.parse(cutoffAtUtc)) ? Date.parse(cutoffAtUtc) : null;
  for (const entry of meta.values()) {
    if (!entry.observed_at || typeof entry.observed_at !== "string") continue;
    if (entry.observed_at.includes("T") && cutoffMs !== null) {
      const observedMs = Date.parse(entry.observed_at);
      if (Number.isFinite(observedMs) && observedMs > cutoffMs) {
        reasons.push(issue(
          "input_after_cutoff",
          `${entry.key}: printed ${entry.observed_at}, after the ${cutoffAtUtc} cutoff`,
          { key: entry.key, observed_at: entry.observed_at }
        ));
      }
    }
    if (entry.source && /usable from the next day/i.test(entry.source) && date && entry.observed_at.slice(0, 10) >= date) {
      reasons.push(issue(
        "input_not_yet_usable",
        `${entry.key}: observation dated ${entry.observed_at.slice(0, 10)} is not usable until the next day`,
        { key: entry.key, observed_at: entry.observed_at }
      ));
    }
  }


  const consumedKeys = adapter.inputKeys.slice();
  const present = consumedKeys.filter((key) => saved && finite(saved[key]));
  const missing = consumedKeys.filter((key) => !present.includes(key));
  const unclocked = [];
  const stampedBeforeCutoff = [];
  for (const key of present) {
    const entry = meta.get(key);
    if (!entry || !entry.observed_at || !String(entry.observed_at).includes("T")) {
      unclocked.push(key);
      continue;
    }
    const observedMs = Date.parse(entry.observed_at);
    if (cutoffMs === null || !Number.isFinite(observedMs) || observedMs > cutoffMs) {
      unclocked.push(key);
    } else {
      stampedBeforeCutoff.push(key);
    }
  }
  if (present.length > 0 && unclocked.length > 0) {
    warnings.push(issue(
      "unclocked_inputs",
      `${unclocked.length} of ${present.length} consumed inputs carry no full timestamp before the cutoff`,
      { keys: unclocked.slice(0, 12) }
    ));
  }
  if (present.length === 0 && saved) {
    warnings.push(issue("no_consumed_inputs", `none of the ${consumedKeys.length} inputs ${adapter.id} reads has a saved value`));
  }

  return {
    mode: "structural",
    accepted: reasons.length === 0,
    structural_accepted: reasons.length === 0,
    reasons,
    warnings,
    cutoff_at_utc: cutoffAtUtc || null,
    contract_cutoff_at_utc: resolved && !resolved.error ? resolved.cutoff_at_utc : null,
    inputs: {
      declared: consumedKeys.length,
      present: present.length,
      missing: missing.length,
      missing_keys: missing.slice(0, 20),
      stamped_before_cutoff: stampedBeforeCutoff.length
    },
    receipted: {
      complete: reasons.length === 0 && present.length > 0 && stampedBeforeCutoff.length === present.length,
      complete_inputs: stampedBeforeCutoff.length,
      required_inputs: present.length,
      unclocked_keys: unclocked.slice(0, 20)
    }
  };
}

/**
 * Score one call against the four session outcomes.
 *
 * The contract is contrarian because a USD-bullish call predicts EUR/USD, gold and NAS100 lower. A flat
 * outcome is kept out of the denominator; a missing outcome is no_outcome; an abstention is no_call.
 *
 * `markets` is the set the caller asked to score. It defaults to all four committed markets so an
 * unqualified call behaves exactly as before; when a run selects fewer test modules, only the markets those
 * modules consume are scored, and the markets that were not asked for are absent rather than counted as
 * no_outcome.
 */
function scoreCall(direction, outcomes, markets = contracts.MARKETS) {
  const list = markets
    .map((market) => (typeof market === "string" ? contracts.MARKETS.find((entry) => entry.key === market) : market))
    .filter(Boolean);
  const results = {};
  for (const market of list) {
    const outcome = outcomes ? outcomes[market.key] : null;
    if (direction === "NO_CALL") results[market.key] = "no_call";
    else if (!outcome || !outcome.direction) results[market.key] = "no_outcome";
    else if (outcome.direction === "FLAT") results[market.key] = "flat";
    else {
      const predicted = direction === "BULLISH" ? market.usd_bullish_predicts : market.usd_bullish_predicts === "UP" ? "DOWN" : "UP";
      results[market.key] = outcome.direction === predicted ? "hit" : "miss";
    }
  }
  return results;
}

function emptyCall() {
  return {
    direction: "NO_CALL",
    direction_label: null,
    conviction: null,
    raw_score: null,
    score_basis: null,
    raw_score_detail: null,
    factors_live: null,
    usable_mechanisms: null,
    agreement: null,
    participation: null,
    missing_inputs: [],
    reason: null,
    model: null,
    version: null
  };
}

/**
 * The market definitions a dataset declares, or null when it carries no matrix.
 *
 * The published artefact now carries `market_matrix`, so the controller can score the configured additional
 * markets without a code change: the selection decides which of them run, and each entry carries its own
 * `usd_bullish_predicts` sign. The primary market is excluded here because its direction is the USD-call lane
 * itself, priced by the caller's own instrument, not a market the call is scored against.
 */
function marketDefinitionsFromDataset(dataset) {
  const matrix = dataset && dataset.market_matrix ? dataset.market_matrix : null;
  if (!matrix || !Array.isArray(matrix.markets)) return null;
  const markets = matrix.markets
    .filter((market) => market.role !== "primary")
    .map((market) => ({
      key: market.key,
      label: market.label,
      outcome_series: market.series_file,
      quote_convention: market.quote_convention,
      quote_direction: market.quote_direction,
      outcome_units: market.outcome_units,
      usd_bullish_predicts: market.usd_bullish_predicts,
      // What this market's own PnL is struck in. A dataset that does not declare it gets no monetary result
      // for that market: the account refuses rather than assuming the account's own currency or 1:1.
      pnl_currency: market.pnl_currency === undefined ? null : market.pnl_currency,
      digits: market.digits
    }));
  return markets.length ? markets : null;
}

/** The two signs a matrix may declare for "a bullish call on this run's asset predicts ...". */
const PREDICTION_SIGNS = Object.freeze(["UP", "DOWN"]);

/**
 * The sign a market's price must move for a bullish call on the run's own asset, read from the declared quote
 * direction rather than inferred from the key.
 *
 * A series priced as the call asset *per unit of something else* (CHF per EUR, CHF per ounce) falls when the call
 * asset strengthens, so a bullish CHF call predicts DOWN. An index of the call asset rises, so it predicts UP. The
 * declaration is what makes the sign checkable: a matrix whose declared direction contradicts its declared sign is
 * refused, because otherwise every morning of it would be recorded as a miss.
 */
const QUOTE_DIRECTION_SIGNS = Object.freeze({
  call_asset_is_quote_currency: "DOWN",
  call_asset_is_the_index: "UP"
});

/**
 * What a dataset must declare before a call can be scored against markets at all.
 *
 * Five omissions used to be silent, and each one turns a run into a USD run without saying so:
 *   - a dataset that names another asset but carries no `market_matrix` would be scored against the committed USD
 *     markets (`contracts.MARKETS`), so a CHF call would be reported against EURUSD, XAUUSD, BTCUSD and NAS100;
 *   - a matrix whose entries declare no `usd_bullish_predicts` sign leaves the scored direction undefined, so every
 *     market of every morning would be recorded as a miss - a wrong number rather than a refusal;
 *   - a matrix with no market beyond its primary market has nothing to score the call against;
 *   - a market that declares no `quote_direction` leaves the direction its price should move for a bullish call
 *     undeclared, and a declaration that contradicts its own sign would score every morning against the opposite;
 *   - a market that declares no `outcome_units` leaves the size an outcome is measured in (a per-cent move, index
 *     points) unstated, so a summary can be quoted in units nobody declared.
 *
 * The field keeps its USD-era name because the published matrices and this controller read it; renaming it is a
 * separate versioned change. What is fixed here is that it is never defaulted: a second currency must declare its own
 * markets, its own signs, its own quote directions and its own units, or the run is refused before a morning is read.
 *
 * @param {object} dataset
 * @returns {string[]} problems, empty when the dataset can be scored
 */
function datasetMarketProblems(dataset) {
  if (!dataset || typeof dataset !== "object") return ["no dataset object was supplied"];
  const problems = [];
  const declaredAsset =
    dataset.asset === undefined || dataset.asset === null ? null : String(dataset.asset).trim().toUpperCase();
  const matrix = dataset.market_matrix && typeof dataset.market_matrix === "object" ? dataset.market_matrix : null;
  if (!matrix) {
    if (declaredAsset && declaredAsset !== "USD") {
      problems.push(
        `the dataset declares asset ${declaredAsset} but carries no market_matrix, so the call would be scored ` +
          `against the committed USD markets (${contracts.MARKETS.map((market) => market.key).join(", ")}); a second ` +
          "currency must declare the markets its own call is scored against"
      );
    }
    return problems;
  }
  const markets = Array.isArray(matrix.markets) ? matrix.markets : [];
  if (markets.length === 0) {
    problems.push("the dataset's market_matrix declares no markets, so there is nothing to score the call against");
    return problems;
  }
  const scored = markets.filter((market) => market && String(market.role || "") !== "primary");
  if (scored.length === 0) {
    problems.push(
      `the dataset's market_matrix declares only its primary market (${matrix.primary_market || "unnamed"}); the primary ` +
        "market is the call lane itself, so no market would be scored"
    );
    return problems;
  }
  for (const market of scored) {
    const key = market && market.key ? String(market.key) : null;
    if (!key) {
      problems.push("a market_matrix entry carries no key, so its outcomes could not be matched to it");
      continue;
    }
    if (!PREDICTION_SIGNS.includes(market.usd_bullish_predicts)) {
      problems.push(
        `market ${key} declares usd_bullish_predicts ${JSON.stringify(market.usd_bullish_predicts)}; a scored market ` +
          `must declare ${PREDICTION_SIGNS.join(" or ")}, because an undeclared sign records every call as a miss ` +
          "instead of refusing the run"
      );
    }
    const declaredDirection = market.quote_direction;
    if (declaredDirection !== undefined && declaredDirection !== null) {
      const expected = QUOTE_DIRECTION_SIGNS[String(declaredDirection)];
      if (!expected) {
        problems.push(
          `market ${key} declares quote_direction ${JSON.stringify(declaredDirection)}, which is not one of ` +
            `${Object.keys(QUOTE_DIRECTION_SIGNS).join(", ")}; the declaration is what makes the sign checkable`
        );
      } else if (PREDICTION_SIGNS.includes(market.usd_bullish_predicts) && market.usd_bullish_predicts !== expected) {
        problems.push(
          `market ${key} declares quote_direction ${declaredDirection}, so a bullish ${declaredAsset || "call"} predicts ` +
            `${expected}, but usd_bullish_predicts is ${market.usd_bullish_predicts}; one of the two is wrong and the run ` +
            "would score every morning against the other"
        );
      }
    } else if (declaredAsset && declaredAsset !== "USD") {
      problems.push(
        `market ${key} declares no quote_direction, so the direction a bullish ${declaredAsset} call moves it is ` +
          `undeclared; expected one of ${Object.keys(QUOTE_DIRECTION_SIGNS).join(", ")}`
      );
    }
    if (declaredAsset && declaredAsset !== "USD") {
      const units = market.outcome_units;
      if (typeof units !== "string" || !units.trim()) {
        problems.push(
          `market ${key} declares no outcome_units, so the unit its outcome is measured in (a per-cent move, index ` +
            "points) is undeclared"
        );
      }
    }
  }
  return problems;
}

/**
 * What a dataset must declare about its own session before its mornings can be resolved at all.
 *
 * The committed contract is 05:00 Europe/London, and a dataset that declares nothing keeps it - that is what every
 * published USD artefact was resolved under. A second currency must not inherit it silently: its decision time, its
 * zone and its weekday rule are part of what its call means, so a missing declaration is refused rather than
 * replaced, and a declaration that cannot be resolved (a malformed time, an unknown zone, no declared transition for
 * the year, an endpoint in another zone) is refused rather than defaulted to London.
 *
 * @param {object} dataset
 * @returns {string[]} problems, empty when the sessions can be resolved
 */
function datasetSessionProblems(dataset) {
  if (!dataset || typeof dataset !== "object") return ["no dataset object was supplied"];
  const problems = [];
  const declaredAsset =
    dataset.asset === undefined || dataset.asset === null ? null : String(dataset.asset).trim().toUpperCase();
  const declared = dataset.session_contract;
  if (!declared || typeof declared !== "object") {
    if (declaredAsset && declaredAsset !== "USD") {
      problems.push(
        `the dataset declares asset ${declaredAsset} but carries no session_contract, so its mornings would be ` +
          `resolved by the committed USD contract (${SESSION_CONTRACT.cutoff_local} ${SESSION_CONTRACT.cutoff_zone}); a ` +
          "second currency must declare the session its own call is cut off in"
      );
    }
    return problems;
  }
  const contract = normaliseSessionContract(declared);
  if (contract.endpoint_day_offset !== undefined && contract.endpoint_day_offset !== 1) {
    problems.push(
      `the dataset's session_contract declares endpoint_day_offset ${JSON.stringify(contract.endpoint_day_offset)}; a ` +
        "session is one local day, so only 1 is compatible with a 24-hour window"
    );
  }
  if (contract.nominal_hours !== undefined && contract.nominal_hours !== 24) {
    problems.push(
      `the dataset's session_contract declares nominal_hours ${JSON.stringify(contract.nominal_hours)}; a session is ` +
        "one local day of 24 nominal hours"
    );
  }
  try {
    resolveSessionInContract(Date.parse("2026-01-05T00:00:00Z"), contract);
  } catch (error) {
    problems.push(`the dataset's session_contract cannot be resolved: ${error.message}`);
  }
  return problems;
}

/**
 * Apply the published label to the structural gate, before any model runs.
 *
 * `structural` publishes the snapshot's own verdict. `receipted` is the same verdict plus the clock: a
 * morning whose consumed inputs are not all stamped before the cutoff is refused here, so the adapter is
 * never handed a morning the caller asked to provenance-gate. The refusal keeps the structural reasons it
 * already had and adds `receipted_incomplete`, which is what a run artefact reports.
 */
function gateValidation(validation, validationMode = "structural") {
  if (!VALIDATION_MODES.includes(validationMode)) {
    throw new Error(`unknown validation mode "${validationMode}"; expected one of ${VALIDATION_MODES.join(", ")}`);
  }
  if (validationMode !== "receipted") return validation;
  validation.mode = "receipted";
  // A structurally refused morning is refused for a stronger reason; keep that reason instead of restating it
  // as a clock problem.
  if (!validation.accepted || validation.receipted.complete) return validation;
  validation.accepted = false;
  validation.reasons.push(issue(
    "receipted_incomplete",
    "receipted gate: not every consumed input carries a full timestamp before the cutoff"
  ));
  return validation;
}

/**
 * Decide one morning: validate, evaluate, score. The model is never called on a morning the structural gate
 * refused, and a model exception is reported as a blocked decision rather than crashing a batch.
 *
 * `options.validationMode` is the label the run publishes. It is applied to the gate, which runs before the
 * adapter, so a `receipted` refusal is a refusal with no model call behind it.
 *
 * `options.testModules` is the run's test selection. It decides which markets are scored and is recorded
 * per module, so a selection is an executed decision rather than a caption: asking for test 2 alone scores
 * the configured markets, asking for tests 3 and 4 alone scores no market outcome and records both modules
 * as blocked on their missing tape. `options.markets` is the dataset's own market list, so a matrix with more
 * markets is scored as configured rather than against a fixed four. `options.sessionContract` is the dataset's
 * declared session (or the committed default), so a morning is resolved against the contract its dataset declared.
 */
/**
 * The path-rule runner, borrowed the same way the eligibility reader is.
 *
 * Walking a tape needs `l2l_simulation` and `execution_accounting`, neither of which is part of the n8n Cloud
 * bundle. A runtime that cannot reach them walks no path - which is correct, because no Cloud dataset carries a
 * tape - and the model call it did make still stands. Borrowing the module here rather than at the top of the file
 * is what keeps this one source valid in both places instead of freezing the Cloud bundle on an older copy.
 */
let tradePathRunnerModule;
function tradePathRunner() {
  if (tradePathRunnerModule === undefined) {
    try {
      tradePathRunnerModule = require("../layer1_engine/trade_path_run");
    } catch (error) {
      tradePathRunnerModule = null;
    }
  }
  return tradePathRunnerModule;
}

/** The resolved `[cutoff, endpoint)` of one morning, in the contract its dataset declared. */
function sessionWindowFor(date, contract = SESSION_CONTRACT) {
  const resolved = cutoffFor(date, contract);
  if (!resolved || resolved.error || !resolved.cutoff_at_utc || !resolved.endpoint_at_utc) return null;
  return { cutoff_at_utc: resolved.cutoff_at_utc, endpoint_at_utc: resolved.endpoint_at_utc };
}

function decideMorning(session, modelId = "current", options = {}) {
  const adapter = resolveLayer1(modelId);
  const selection = testModules.resolveModules(options.testModules);
  const definitions = Array.isArray(options.markets) && options.markets.length ? options.markets : contracts.MARKETS;
  const marketKeys = testModules.marketsFor(selection, definitions.map((market) => market.key));
  const scoredMarkets = definitions.filter((market) => marketKeys.includes(market.key));
  const sessionContract = options.sessionContract || SESSION_CONTRACT;
  const date = session && session.date ? session.date : null;
  const values = session ? (session.saved_inputs || session.values || {}) : {};
  const snapshot = {
    date,
    cutoff_at_utc: session ? session.cutoff_at_utc : null,
    values,
    input_meta: session ? session.input_meta : undefined,
    source_legend: session ? session.source_legend : undefined
  };
  const validation = gateValidation(
    validateSnapshot(snapshot, adapter, sessionContract),
    options.validationMode || "structural"
  );
  const base = {
    date,
    model: adapter.id,
    model_label: adapter.label,
    model_version: adapter.version,
    status: "blocked",
    call: emptyCall(),
    validation,
    tests: {
      modules: testModules.idsOf(selection),
      scored_markets: marketKeys,
      states: testModules.moduleRunStates({ modules: selection, results: [], session })
    },
    results: null,
    outcomes: session && session.outcomes ? session.outcomes : null
  };
  if (!validation.accepted) {
    base.call = Object.assign(emptyCall(), {
      model: adapter.id,
      version: adapter.version,
      reason: validation.reasons.map((reason) => reason.message).join("; ")
    });
    return base;
  }
  try {
    const fresh = adapter.evaluate({ date, values });
    const call = normaliseCall(adapter, fresh);
    const results = scoreCall(call.direction, base.outcomes, scoredMarkets);
    base.tests.states = testModules.moduleRunStates({
      modules: selection,
      results: Object.keys(results).map((market) => ({ market, result: results[market] })),
      session
    });
    // A `trade_paths` module's state is a statement about the data a morning carries. The paths themselves are
    // walked here, once, over this morning's declared levels and tape, so the record carries executions and not
    // only a state: entry, exit, R and the account behind every filled path. A morning with no tape, or a
    // selection that asks for no path rule, adds nothing and leaves the decision exactly as it was.
    const pathRunner = session.trade_paths ? tradePathRunner() : null;
    const tradePaths = pathRunner
      ? pathRunner.runSessionTradePaths({
          modules: selection,
          session,
          marketDefinitions: definitions,
          callDirection: call.direction,
          window: sessionWindowFor(date, sessionContract),
          // The account this morning opens with, and the conversion policy the dataset declared. Both are the
          // run's, not this morning's: a morning never restarts the balance and never invents a rate.
          openingAccounts: options.accounts || null,
          accounting: options.accounting || null,
          // The run's own arming scope, when it names one. The documented runner reports which scope armed the
          // setups and whether it came from the run or the dataset.
          arming: options.arming || null
        })
      : null;
    if (tradePaths) base.tests.trade_paths = tradePaths;
    return Object.assign(base, {
      status: call.direction === "NO_CALL" ? "abstained" : "allowed",
      call,
      results
    });
  } catch (error) {
    base.call = Object.assign(emptyCall(), {
      model: adapter.id,
      version: adapter.version,
      reason: `layer1_error: ${error.message}`
    });
    validation.reasons.push(issue("layer1_error", error.message));
    return base;
  }
}


function wilsonLowerBound(hits, scored, z = 1.96) {
  if (scored === 0) return null;
  const p = hits / scored;
  const denominator = 1 + (z * z) / scored;
  const centre = p + (z * z) / (2 * scored);
  const margin = z * Math.sqrt((p * (1 - p)) / scored + (z * z) / (4 * scored * scored));
  return round((centre - margin) / denominator, 4);
}

function emptyMarketTally() {
  return { hit: 0, miss: 0, flat: 0, no_outcome: 0, no_call: 0, scored: 0, accuracy: null, wilson_lower_95: null };
}

function addResult(tally, result) {
  if (Object.prototype.hasOwnProperty.call(tally, result)) tally[result] += 1;
  else tally.no_outcome += 1;
}

function finishTally(tally) {
  tally.scored = tally.hit + tally.miss;
  tally.accuracy = tally.scored > 0 ? round(tally.hit / tally.scored, 4) : null;
  tally.wilson_lower_95 = wilsonLowerBound(tally.hit, tally.scored);
  return tally;
}

/** Aggregate a list of decisions without looking at a model or a file. */
/**
 * Aggregate a list of decisions without looking at a model or a file.
 *
 * `options.markets` restricts the per-market tallies to the markets the run actually scored. An unscored
 * market is omitted rather than reported as a zero, because "not asked" and "asked and empty" are different
 * facts about a run.
 */
function summarise(decisions, options = {}) {
  const statuses = { blocked: 0, allowed: 0, abstained: 0 };
  const validation = {
    structural_accepted: 0,
    structural_blocked: 0,
    receipted_complete: 0,
    receipted_incomplete: 0
  };
  const restricted = Array.isArray(options.markets);
  const catalog = Array.isArray(options.catalog) && options.catalog.length ? options.catalog : contracts.MARKETS;
  const scoredMarketKeys = restricted
    ? options.markets.map((market) => (typeof market === "string" ? market : market.key))
    : catalog.map((market) => market.key);
  const marketList = catalog.filter((market) => scoredMarketKeys.includes(market.key));
  const markets = {};
  for (const market of marketList) markets[market.key] = emptyMarketTally();
  const pooled = emptyMarketTally();
  const reasons = {};
  for (const decision of decisions) {
    if (Object.prototype.hasOwnProperty.call(statuses, decision.status)) statuses[decision.status] += 1;
    const structural = decision.validation
      ? (decision.validation.structural_accepted === undefined ? decision.validation.accepted : decision.validation.structural_accepted)
      : false;
    if (structural) validation.structural_accepted += 1;
    else validation.structural_blocked += 1;
    if (decision.validation && decision.validation.receipted && decision.validation.receipted.complete) {
      validation.receipted_complete += 1;
    } else {
      validation.receipted_incomplete += 1;
    }
    for (const reason of (decision.validation && decision.validation.reasons) || []) {
      reasons[reason.code] = (reasons[reason.code] || 0) + 1;
    }
    if (!decision.results) continue;
    for (const market of marketList) {
      const result = decision.results[market.key] || "no_outcome";
      addResult(markets[market.key], result);
      addResult(pooled, result);
    }
  }
  for (const market of marketList) finishTally(markets[market.key]);
  finishTally(pooled);
  return Object.assign({
    sessions: decisions.length,
    statuses,
    validation,
    blocked_reasons: reasons,
    markets,
    pooled,
    participation: round(statuses.allowed / Math.max(1, statuses.allowed + statuses.abstained), 4)
  }, marketList.length === catalog.length ? {} : { scored_markets: marketList.map((market) => market.key) });
}

function sessionWindow(decisions) {
  const dates = decisions.map((decision) => decision.date).filter(Boolean).sort();
  return {
    from: dates.length ? dates[0] : null,
    to: dates.length ? dates[dates.length - 1] : null,
    requested_dates: decisions.length
  };
}

function normaliseDataset(dataset, datasetPath = null) {
  if (!dataset || !Array.isArray(dataset.sessions)) {
    throw new Error("dataset has no sessions array");
  }
  const sourceLegend = dataset.input_source_legend || [];
  return {
    dataset: {
      path: datasetPath,
      schema_version: dataset.schema_version || null,
      run_version: dataset.run ? dataset.run.run_version || null : null,
      generated_at: dataset.generated_at || null,
      sessions: dataset.sessions.length
    },
    sessions: dataset.sessions.map((session) => Object.assign({}, session, { source_legend: sourceLegend }))
  };
}

function selectSessions(sessions, { dates, from, to } = {}) {
  if (Array.isArray(dates) && dates.length > 0) {
    const byDate = new Map(sessions.map((session) => [session.date, session]));
    return dates.map((date) => byDate.get(date) || null);
  }
  return sessions.filter((session) => {
    if (from && session.date < from) return false;
    if (to && session.date > to) return false;
    return true;
  });
}

function missingDateDecision(date, modelId, validationMode = "structural") {
  const adapter = resolveLayer1(modelId);
  return {
    date,
    model: adapter.id,
    model_label: adapter.label,
    model_version: adapter.version,
    status: "blocked",
    call: Object.assign(emptyCall(), {
      model: adapter.id,
      version: adapter.version,
      reason: `no snapshot for ${date} in the dataset`
    }),
    validation: {
      mode: validationMode,
      accepted: false,
      reasons: [issue("not_in_dataset", `no snapshot for ${date} in the dataset`)],
      warnings: [],
      receipted: { complete: false, complete_inputs: 0, required_inputs: 0, unclocked_keys: [] }
    },
    results: null,
    outcomes: null
  };
}


/**
 * Where the candidate's own register is read from, and the shape a refusal takes.
 *
 * The gate sits in the scoring entry point rather than beside it: a caller may not compute a morning and then decide
 * whether it was allowed to. `ScoringRefused` is thrown before a single decision exists, and it carries the problems
 * and the eligibility record so the caller can print the whole of the refusal instead of a sentence.
 */
const CANDIDATE_REGISTER_PATH =
  "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/requirements.register.json";

/**
 * The checkout root that path is read from, resolved when a candidate claim is made rather than when this module
 * loads.
 *
 * It may come back `null`: the Cloud bundle has no `node:path` and no `__dirname`, and it never makes a candidate
 * claim, so a runtime that cannot resolve a root must not fail while merely loading this file.
 */
function scoringRoot() {
  try {
    return require("node:path").resolve(__dirname, "../../..");
  } catch (error) {
    return null;
  }
}

class ScoringRefused extends Error {
  constructor(problems, { claim = "candidate", eligibility = null } = {}) {
    const list = Array.isArray(problems) ? problems.filter(Boolean) : [String(problems)];
    super(`scoring refused before any result was produced: ${list[0] || "no reason given"}`);
    this.name = "ScoringRefused";
    this.stage = "scoring";
    this.claim = claim;
    this.problems = list;
    this.eligibility = eligibility;
  }
}

function readJsonIfPresent(file) {
  try {
    return JSON.parse(require("node:fs").readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    return null;
  }
}

/** Join a register path onto a root, if this runtime has a root and a `node:path` to join with. */
function joinIfRooted(base, relative) {
  if (!base) return null;
  try {
    return require("node:path").join(base, relative);
  } catch (error) {
    return null;
  }
}

/**
 * The scoring gate: what this run is claiming, and whether that claim survives the register and the artefacts.
 *
 * Two claims are named, and only one of them is a score. `proxy` is the default: it runs the registered research books
 * and reports what they did, and its accuracy is a proxy measurement that may not be published as the candidate's
 * result - the report says so on every one of them. `candidate` claims the result *is* the candidate's, and that claim
 * is checked before anything is computed: the register's blocking requirements by scope, a model that declares a rule
 * and a design, a registered rule artefact with a version, an approval and a digest reproduced from the file, and a
 * frozen evaluation configuration. A caller cannot pass `eligible: true`: this function always re-runs `assess` and
 * always re-reads the record through `admissible`.
 *
 * @param {object} options
 * @param {object|null} [options.scoring] `{ claim, register, model, artefacts, evaluation, root, registerPath }`
 * @param {object|null} [options.adapter] the resolved Layer 1 adapter the run would score with
 * @returns {{claim: string, allowed: boolean, candidate: string, reason?: string, eligibility?: object}}
 * @throws {ScoringRefused} when the claim is `candidate` and the evidence does not hold
 */
function scoringGate({ scoring = null, adapter = null, root = scoringRoot(), asset = null } = {}) {
  const request = scoring && typeof scoring === "object" ? scoring : {};
  const claim =
    request.claim === undefined || request.claim === null ? "proxy" : String(request.claim).trim().toLowerCase();
  if (claim !== "proxy" && claim !== "candidate") {
    throw new Error(`unknown scoring claim ${JSON.stringify(request.claim)}; expected proxy or candidate`);
  }
  if (claim === "proxy") {
    // The named candidate is a USD book. A run over another currency reports the same proxy refusal, but says
    // plainly that the claim it cannot make is someone else's: a CHF record must not read as if it were the USD
    // candidate's own run waiting to be published.
    const runAsset = asset ? String(asset).toUpperCase() : "USD";
    const usdScoped = runAsset === "USD";
    return {
      claim,
      allowed: false,
      published: false,
      candidate: targetModel.CANDIDATE.id,
      reason: usdScoped
        ? "a proxy measurement is not a score: the registered books run, their accuracy is reported as a proxy, and no " +
          `number from them is published as ${targetModel.CANDIDATE.id}'s result`
        : "a proxy measurement is not a score: the registered books run, their accuracy is reported as a proxy, and no " +
          `number from them is published as ${targetModel.CANDIDATE.id}'s result. That candidate is a USD book and this ` +
          `run's asset is ${runAsset}, so the run can neither support nor borrow its claim.`,
    };
  }

  // A candidate claim is about the candidate's own run, so the adapter has to be the candidate's own book. The registry
  // carries control, challenger and fixture adapters and no candidate adapter, which is the same fact the identity
  // module records: the candidate is not executable yet.
  //
  // The eligibility reader is borrowed here rather than at the top of the file: it opens files and hashes them, and the
  // n8n Cloud runtime - which loads this same source as a bundle module - only ever makes the `proxy` claim. A runtime
  // that cannot reach the register still refuses a candidate claim, and it refuses it as unavailable rule evidence
  // rather than as a missing module or a missing filesystem: the caller is told what could not be checked.
  let scoringEligibility;
  try {
    scoringEligibility = require("../../../lib/layer1_backtesting/scoring_eligibility");
  } catch (error) {
    throw new ScoringRefused(
      [
        "a candidate claim is refused here: the rule evidence that would admit it - the requirements register and " +
          "lib/layer1_backtesting/scoring_eligibility, which reads and hashes the register - is not part of this " +
          "runtime, so the candidate's rule evidence cannot be checked",
        `the rule-evidence reader was unreachable: ${error && error.message ? error.message : String(error)}`,
      ],
      { claim }
    );
  }
  const adapterProblems = [];
  if (!adapter || adapter.is_the_candidate !== true || String(adapter.id) !== targetModel.CANDIDATE.id) {
    adapterProblems.push(
      `a candidate claim requires an adapter registered as ${targetModel.CANDIDATE.id} with is_the_candidate: true; ` +
        `this run would score ${adapter && adapter.id ? adapter.id : "nothing"}`
    );
  }

  const base = request.root || root;
  const registerPath = request.registerPath || CANDIDATE_REGISTER_PATH;
  const registerFile = joinIfRooted(base, registerPath);
  const register = request.register === undefined && registerFile ? readJsonIfPresent(registerFile) : request.register;
  const model = request.model || {
    id: targetModel.CANDIDATE.id,
    rule_defined: targetModel.CANDIDATE.rule_defined,
    is_the_candidate: true,
    design: request.design || null,
  };
  const verdict = scoringEligibility.assess({
    register,
    model,
    artefacts: Array.isArray(request.artefacts) ? request.artefacts : [],
    evaluation: request.evaluation || null,
    root: base,
    registerPath,
  });
  const admission = scoringEligibility.admissible(verdict.evidence);
  const problems = adapterProblems.slice();
  for (const line of verdict.problems.concat(admission.problems)) {
    if (!problems.includes(line)) problems.push(line);
  }
  if (problems.length > 0) throw new ScoringRefused(problems, { claim, eligibility: verdict.evidence });
  return { claim, allowed: true, published: true, candidate: targetModel.CANDIDATE.id, eligibility: verdict.evidence };
}

/**
 * Run one model over a dataset, a date range or an explicit date list.
 *
 * `validationMode` names the published label. `structural` runs every internally valid morning.
 * `receipted` refuses a morning whose consumed inputs are not all stamped before the cutoff, which is the
 * honest behaviour when the caller asked for provenance rather than presence. The label is applied inside
 * `decideMorning`, before the adapter, so a refused morning never reaches a model: it carries the gate's
 * reason, no direction and no result, and is counted as blocked rather than scored.
 */
function runBacktest({
  dataset,
  datasetPath = null,
  model = "current",
  adapter = null,
  dates = null,
  from = null,
  to = null,
  validationMode = "structural",
  testModules: requestedTests = null,
  includeDecisions = true,
  scoring = null,
  accounts = null,
  arming = null
} = {}) {
  if (!VALIDATION_MODES.includes(validationMode)) {
    throw new Error(`unknown validation mode "${validationMode}"; expected one of ${VALIDATION_MODES.join(", ")}`);
  }
  // Before a single decision exists: what is this run claiming, and may it claim it? A `candidate` claim that the
  // register, the rule artefact or the evaluation plan does not support throws here, so no result is ever produced and
  // then retracted.
  const layer1 = resolveLayer1(adapter || model);
  const scoringClaim = scoringGate({ scoring, adapter: layer1, asset: dataset && dataset.asset ? dataset.asset : null });
  const selection = testModules.resolveModules(requestedTests);
  const matrix = dataset && dataset.market_matrix ? dataset.market_matrix : null;
  // A dataset that cannot say what its call is scored against is refused here, not defaulted to the USD markets: the
  // default is what made a second currency's run look finished while it was scoring somebody else's markets. The same
  // applies to the session: a dataset that cannot say when its own call is cut off is refused, not resolved by London.
  const shapeProblems = datasetMarketProblems(dataset).concat(datasetSessionProblems(dataset));
  if (shapeProblems.length > 0) {
    throw new Error(`the dataset cannot be scored: ${shapeProblems.join("; ")}`);
  }
  const sessionDeclaration = sessionContractFor(dataset);
  const marketDefinitions = marketDefinitionsFromDataset(dataset) || contracts.MARKETS;
  const scoredMarketKeys = testModules.marketsFor(selection, marketDefinitions.map((market) => market.key));
  const normalised = normaliseDataset(dataset, datasetPath);
  const selected = selectSessions(normalised.sessions, { dates, from, to });
  // The account is the run's, not the morning's: the balance a morning ends with is the one the next opens with,
  // and each selected test module keeps its own balance so two rules are never charged into one equity curve.
  // The conversion policy is the dataset's own declaration, carried here so every morning reads the same one.
  const accountingDeclaration = dataset && dataset.accounting ? dataset.accounting : null;
  let carry = accounts;
  const decisions = selected.map((session) => {
    if (!session) return null;
    // The published label travels into the decision, so the gate refuses before the adapter is called and a
    // refusal is a refusal rather than a call that is retracted afterwards.
    const decision = decideMorning(session, layer1, {
      testModules: selection,
      markets: marketDefinitions,
      validationMode,
      sessionContract: sessionDeclaration.contract,
      accounts: carry,
      accounting: accountingDeclaration,
      arming
    });
    const after = decision && decision.tests && decision.tests.trade_paths ? decision.tests.trade_paths.accounts : null;
    if (after) carry = after;
    return decision;
  }).map((decision, index) => decision || missingDateDecision(dates[index], layer1, validationMode));
  const testConfiguration = {
    modules: testModules.idsOf(selection),
    defaulted: requestedTests === undefined || requestedTests === null || requestedTests === "",
    scored_markets: scoredMarketKeys,
    simulations: testModules.simulationsFor(selection),
    market_matrix: matrix
      ? {
          id: matrix.id || null,
          fingerprint: matrix.fingerprint || null,
          primary_market: matrix.primary_market || null,
          additional_markets: Array.isArray(matrix.additional_markets) ? matrix.additional_markets.slice() : [],
          combination_count: matrix.combination_count === undefined ? null : matrix.combination_count,
          tests: Array.isArray(matrix.tests) ? matrix.tests.map((test) => test.id) : [],
          source: "dataset.market_matrix (the artefact the run fetched)"
        }
      : null
  };
  // A run-level arming scope is bound here and in the run identity, and reported only when the run names one: a
  // record from before this existed reports exactly the fields it reported then.
  if (arming !== undefined && arming !== null && arming !== "") testConfiguration.arming = String(arming);
  // The declared session contract is a fact of the run's declaration, not of the controller's report: it is bound into
  // the run identity once (see run_store.buildIdentity), so the saved result does not restate it. A USD dataset
  // declares none and keeps the committed London contract by name.
  const report = {
    controller_version: CONTROLLER_VERSION,
    dataset: normalised.dataset,
    layer1: {
      id: layer1.id,
      identity: layer1.identity || layer1.version,
      label: layer1.label,
      version: layer1.version,
      role: layer1.role || null,
      kind: layer1.kind || null,
      fixture: layer1.fixtures === true,
      source: layer1.source || null,
      minimum_inputs: finite(layer1.minimumInputs) ? layer1.minimumInputs : null,
      input_contract: layer1.input_contract || null
    },
    validation_mode: validationMode,
    test_configuration: testConfiguration,
    window: sessionWindow(decisions),
    scoring: scoringClaim,
    summary: summarise(decisions, { markets: scoredMarketKeys, catalog: marketDefinitions }),
    decisions: includeDecisions ? decisions : undefined
  };
  // Only a run whose selection actually walked a tape has an account. A run without one reports exactly the fields
  // it reported before this existed, which is what keeps every committed record's bytes unchanged.
  const accountingDocument = accountingReport(decisions);
  if (accountingDocument) {
    report.accounting = accountingDocument;
    report.accounts_after = carry;
  }
  return report;
}

/**
 * The period account, assembled from the segments each morning produced.
 *
 * A segment is one morning of one module; the period account of a module is the last segment's closing state,
 * which is the state the module's balance is carried in. Nothing is recomputed here: the numbers are the ones
 * `accountFor` returned when the morning ran, so a reader can re-derive any of them from that morning's rows.
 */
function accountingReport(decisions) {
  const segments = [];
  for (const decision of decisions) {
    const block = decision && decision.tests && decision.tests.trade_paths ? decision.tests.trade_paths : null;
    if (!block || !Array.isArray(block.modules)) continue;
    for (const module of block.modules) {
      if (!module.account) continue;
      segments.push({
        date: decision.date,
        module: module.id,
        simulation: module.simulation,
        account: module.account
      });
    }
  }
  if (segments.length === 0) return null;
  const ids = [...new Set(segments.map((segment) => segment.module))];
  const last = segments[segments.length - 1].account;
  return {
    policy: last.policy,
    currency: last.currency,
    cost_model: last.cost_model,
    modules: ids.map((id) => {
      const own = segments.filter((segment) => segment.module === id);
      const final = own[own.length - 1].account;
      return {
        module: id,
        simulation: own[0].simulation,
        mornings: own.length,
        opening_balance: own[0].account.opening.equity,
        closing: final.closed,
        monetary: final.monetary,
        segments: own.map((segment) => ({
          date: segment.date,
          opening_equity: segment.account.opening.equity,
          closing_equity: segment.account.closed.equity,
          monetary: segment.account.monetary.status,
          // Every rate this morning used, with the instant it was read, so a period can be re-priced row by row.
          conversions: segment.account.monetary.conversions,
          lots: segment.account.rows.filter((row) => !row.skipped).map((row) => row.lots)
        }))
      };
    }),
    statement:
      "One account per selected test module, carried from the run's first fill to its last: the balance a morning " +
      "ends with is the one the next opens with, sizing is 1% of that running balance, and every trade's money is " +
      "converted into the account's currency at the rate declared for it. Two modules never share a balance."
  };
}

function accuracyDelta(candidate, baseline) {
  if (!candidate || !baseline || candidate.accuracy === null || baseline.accuracy === null) return null;
  return round(candidate.accuracy - baseline.accuracy, 4);
}

/** Run several adapters over exactly the same mornings and report per-market deltas against the first. */
function compareBacktests({
  dataset,
  datasetPath = null,
  models = registry.DEFAULT_SELECTION,
  dates = null,
  from = null,
  to = null,
  validationMode = "structural",
  includeDecisions = false,
  scoring = null
} = {}) {
  if (!Array.isArray(models) || models.length === 0) throw new Error("models must be a non-empty array");
  const reports = {};
  for (const model of models) {
    reports[model] = runBacktest({
      dataset,
      datasetPath,
      model,
      dates,
      from,
      to,
      validationMode,
      includeDecisions,
      scoring
    });
  }
  const baselineId = models[0];
  const baseline = reports[baselineId];
  const deltas = {};
  for (const model of models.slice(1)) {
    const candidate = reports[model];
    deltas[model] = { baseline: baselineId, markets: {}, pooled: accuracyDelta(candidate.summary.pooled, baseline.summary.pooled) };
    for (const market of contracts.MARKETS) {
      deltas[model].markets[market.key] = accuracyDelta(
        candidate.summary.markets[market.key],
        baseline.summary.markets[market.key]
      );
    }
  }
  return {
    controller_version: CONTROLLER_VERSION,
    dataset: baseline.dataset,
    models,
    baseline: baselineId,
    validation_mode: validationMode,
    window: baseline.window,
    reports,
    deltas,
    labels: {
      research_only: "Research only. Accuracy is gross of costs and is not an edge claim.",
      comparison: "A delta is candidate accuracy minus baseline accuracy over the same scored mornings; a null delta has no common denominator."
    }
  };
}


/**
 * Re-run every stored call from `saved_inputs` and compare it with the committed record.
 *
 * This is the seam's acceptance test: all three models must reproduce direction, conviction and raw score
 * exactly, and the controller's own scoring must reproduce the stored per-market results. A mismatch is
 * reported with the field names rather than thrown, so the CLI can publish the evidence and fail.
 */
function checkParity(dataset) {
  const normalised = normaliseDataset(dataset);
  const perModel = {};
  // A registered model the committed panel does not carry (for example a fixture) is reported as not
  // covered instead of being scored as a mismatch against a call that was never stored.
  const checkedModels = MODEL_IDS.filter((model) => normalised.sessions.some((session) => session.models && session.models[model]));
  const notCovered = MODEL_IDS.filter((model) => !checkedModels.includes(model));
  for (const model of checkedModels) {
    const adapter = resolveLayer1(model);
    const mismatches = [];
    const resultMismatches = [];
    let decisionMatches = 0;
    let resultChecks = 0;
    let resultMatches = 0;
    for (const session of normalised.sessions) {
      const stored = session.models ? session.models[model] : null;
      const decision = decideMorning(session, model);
      const fields = [];
      if (!stored) fields.push("missing_stored_call");
      else {
        if (stored.direction !== decision.call.direction) fields.push("direction");
        if (stored.conviction !== decision.call.conviction) fields.push("conviction");
        const raw = model === "current" ? stored.conviction_raw : stored.raw_score;
        if (raw !== decision.call.raw_score) fields.push(model === "current" ? "conviction_raw" : "raw_score");
        if (model === "current") {
          const netWeight = decision.call.raw_score_detail ? decision.call.raw_score_detail.net_weight : null;
          if ((stored.net_weight === undefined ? null : stored.net_weight) !== netWeight) fields.push("net_weight");
        }
      }
      if (fields.length === 0) decisionMatches += 1;
      else if (mismatches.length < 20) {
        mismatches.push({
          date: session.date,
          fields,
          stored_direction: stored ? stored.direction : null,
          fresh_direction: decision.call.direction,
          stored_conviction: stored ? stored.conviction : null,
          fresh_conviction: decision.call.conviction,
          stored_raw: stored ? (model === "current" ? stored.conviction_raw : stored.raw_score) : null,
          fresh_raw: decision.call.raw_score
        });
      }

      const storedResults = session.results ? session.results[model] : null;
      if (storedResults) {
        for (const market of contracts.MARKETS) {
          resultChecks += 1;
          if (storedResults[market.key] === decision.results[market.key]) resultMatches += 1;
          else if (resultMismatches.length < 20) {
            resultMismatches.push({
              date: session.date,
              market: market.key,
              stored: storedResults[market.key] || null,
              fresh: decision.results[market.key] || null
            });
          }
        }
      }
    }
    perModel[model] = {
      model,
      version: adapter.version,
      source: adapter.source,
      checked: normalised.sessions.length,
      decision_matches: decisionMatches,
      decision_mismatches: normalised.sessions.length - decisionMatches,
      mismatch_samples: mismatches,
      results_checked: resultChecks,
      result_matches: resultMatches,
      result_mismatches: resultChecks - resultMatches,
      result_mismatch_samples: resultMismatches,
      ok: mismatches.length === 0 && resultMismatches.length === 0
    };
  }
  const totalChecked = Object.values(perModel).reduce((sum, entry) => sum + entry.checked, 0);
  const totalDecisionMatches = Object.values(perModel).reduce((sum, entry) => sum + entry.decision_matches, 0);
  const totalResultChecks = Object.values(perModel).reduce((sum, entry) => sum + entry.results_checked, 0);
  const totalResultMatches = Object.values(perModel).reduce((sum, entry) => sum + entry.result_matches, 0);
  return {
    controller_version: CONTROLLER_VERSION,
    dataset: normalised.dataset,
    ok: Object.values(perModel).every((entry) => entry.ok),
    checked: totalChecked,
    decision_matches: totalDecisionMatches,
    decision_mismatches: totalChecked - totalDecisionMatches,
    results_checked: totalResultChecks,
    result_matches: totalResultMatches,
    result_mismatches: totalResultChecks - totalResultMatches,
    per_model: perModel,
    not_covered: notCovered
  };
}

function lookbackDates(dataset, { dates, from, to } = {}) {
  const normalised = normaliseDataset(dataset);
  return selectSessions(normalised.sessions, { dates, from, to })
    .filter(Boolean)
    .map((session) => session.date);
}

module.exports = {
  CONTROLLER_VERSION,
  VALIDATION_MODES,
  MODEL_IDS,
  LAYER1_ADAPTERS,
  CURRENT_INPUT_KEYS,
  CANDIDATE_REGISTER_PATH,
  ScoringRefused,
  scoringGate,
  TEST_MODULES: testModules.MODULES,
  DEFAULT_TEST_MODULES: testModules.DEFAULT_SELECTION,
  resolveTestModules: testModules.resolveModules,
  resolveLayer1,
  parseIsoDate,
  validateSnapshot,
  gateValidation,
  scoreCall,
  marketDefinitionsFromDataset,
  datasetMarketProblems,
  datasetSessionProblems,
  sessionContractFor,
  sessionContractRecord,
  decideMorning,
  summarise,
  runBacktest,
  compareBacktests,
  checkParity,
  lookbackDates,
  wilsonLowerBound
};

