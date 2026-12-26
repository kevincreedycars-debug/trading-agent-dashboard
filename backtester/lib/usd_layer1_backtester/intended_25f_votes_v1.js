"use strict";

/**
 * The intended 25-factor book's twelve signal votes, computed from the fields the model declares.
 *
 * `decision_rules_v1` turns votes into a direction, a band and a trade answer; it never computes a vote.
 * `rule_wiring` executes RG-1, RG-3, RG-4 and RG-5 for the audit page. This module is the missing layer
 * between them: for each of the twelve signals named in `config/usd_l1_decision_rules_v1.json` it reads the
 * declared fields and returns -1, 0 or +1, or `null` when the field is absent at the cutoff.
 *
 * Every number here is the accepted owner answer, not a fitted parameter:
 *
 *   - MD-1 (`rulebook_sign_only_for_changes`, accepted): the five change votes - broad_dollar, gold, equities,
 *     vix_change and session_momentum - vote the sign of their change and carry no deadband. `vix_level` keeps
 *     the 25 / 16 level thresholds of `usd-layer1-challenger-v0`, the only thresholds a frozen document states
 *     for a level vote, and they are applied through that file's own vote spec interpreter.
 *   - MD-2 (`eurusd_usdjpy_1s`, accepted): session_momentum averages two one-session mirrors,
 *     `fx_eurusd_momentum_1s_pct` (USD inverted) and `fx_usdjpy_momentum_1s_pct` (USD direct). Both legs are
 *     required; one missing leg means the signal is absent, not half a vote.
 *   - MD-3 (`required_leg`, accepted): safe_haven requires all three one-day changes, so the vote is absent on
 *     any morning on which gold, USD/JPY or USD/CHF has no usable one-session change. The arithmetic stays
 *     RG-5's: gold and USD/JPY both weakening by more than 0.25% votes +1 USD, both strengthening -1, else 0,
 *     with USD/CHF recorded as the confirmation leg.
 *   - MD-4 (`declare_windowed_transform`, accepted): the ESTIMATOR behind fx_eurusd_volatility_ratio_60s is the
 *     caller's to supply; the gate reads the field the decision file names and never recomputes it, so no
 *     window or estimator is invented here. MD-6 (`vintage_ship_capped`, accepted): a session's release
 *     schedule counts as staged only where an archived pre-cutoff capture proves the version in force, which
 *     the sealed calendar record carries as its CAL-RULE-2 state.
 *   - MD-5 (`declare_in_versioned_rulebook`, accepted): the overnight range window runs 21:00 Europe/London the
 *     previous day to the 05:00 cutoff. The fields arrive precomputed; RG-3's thresholds are unchanged.
 *
 * Absence is never a zero vote (S-11, IR-10): a missing field returns `null` with the field named, so the
 * family mean is taken over the signals that exist and the eligibility test can see the shortfall.
 */

const decisionRules = require("./decision_rules_v1");
const ruleWiring = require("./rule_wiring");
const challengerV0 = require("./challenger");
const usdL1Votes = require("../../../lib/usd_l1_votes");
const f8FedBias = require("./f8_fed_bias");

const VERSION = "usd-l1-intended-25f-votes-v1";
const MD_BINDING = Object.freeze({
  MD_1: "rulebook_sign_only_for_changes",
  MD_2: "eurusd_usdjpy_1s",
  MD_3: "required_leg",
  MD_4: "declare_windowed_transform",
  MD_5: "declare_in_versioned_rulebook",
  MD_6: "vintage_ship_capped",
  MD_7: "recorded_for_v1",
  MD_8: "book_23_fields_headline"
});

/** The 25 / 16 regime spec, taken from the frozen challenger rather than restated here. */
const VIX_REGIME_SPEC = Object.freeze(
  (challengerV0.MECHANISM_SPECS.find((mechanism) => mechanism.id === "vix_regime") || { vote_spec: [] }).vote_spec
);
/** RG-5's magnitude threshold in percent, read from the rule that froze it. */
const SAFE_HAVEN_PCT = ruleWiring.SAFE_HAVEN_PCT;

/**
 * One entry per voting signal, in the decision file's order. `fields` names every input the vote reads;
 * `rule` is short prose for the trace, `threshold` names where the number came from.
 */
const SIGNALS = Object.freeze([
  Object.freeze({ id: "us_2y", family: "rates", factor_id: "live.f2-us-2y-delta", fields: ["us_2y_d5_bps"], rule: "sign of the five-session change in bps", threshold: "sign only (no threshold)" }),
  Object.freeze({ id: "real_yield", family: "rates", factor_id: "live.f4-real-yield-delta", fields: ["us_10y_real_d5_bps"], rule: "sign of the five-session change in bps", threshold: "sign only (no threshold)" }),
  Object.freeze({ id: "relative_front_end", family: "rates", factor_id: "rates.relative-front-end-delta", fields: ["us_de_2y_spread_d5_bps"], rule: "sign of the five-session spread change in bps; widening is USD positive", threshold: "sign only, RG-1 (no threshold)" }),
  Object.freeze({ id: "vix_level", family: "risk", factor_id: "live.f1-vix-level", fields: ["vix_level"], rule: "above 25 votes -1 USD, below 16 votes +1, otherwise 0", threshold: "25 / 16, challenger v0 vix_regime (MD-1)" }),
  Object.freeze({ id: "vix_change", family: "risk", factor_id: "risk.vix-level-and-change-at-cutoff", fields: ["vix_d5_chg"], rule: "sign of the five-session change, inverted: a rise votes -1 USD, a fall +1", threshold: "sign only (MD-1)" }),
  Object.freeze({ id: "safe_haven", family: "risk", factor_id: "risk.usd-safe-haven-demand", fields: ["gold_d1_pct", "usdjpy_d1_pct", "usdchf_d1_pct"], rule: "RG-5 on gold and USD/JPY beyond 0.25%; all three one-day changes required", threshold: "0.25%, RG-5; three legs required (MD-3)" }),
  Object.freeze({ id: "broad_dollar", family: "usd", factor_id: "live.f5-dxy-delta", fields: ["broad_dollar_d5_pct"], rule: "sign of the five-session broad-dollar change: up +1 USD, down -1", threshold: "sign only (MD-1)" }),
  Object.freeze({ id: "session_momentum", family: "usd", factor_id: "fx.usd-session-momentum", fields: ["fx_eurusd_momentum_1s_pct", "fx_usdjpy_momentum_1s_pct"], rule: "mean of the EUR/USD mirror (inverted) and the USD/JPY mirror (direct)", threshold: "sign only; two one-session mirrors (MD-1, MD-2)" }),
  Object.freeze({ id: "overnight_range", family: "usd", factor_id: "fx.usd-overnight-range-position", fields: ["fx_overnight_range_position", "fx_overnight_range_pips"], rule: "RG-3: position at least 0.70 votes +1 USD, at most 0.30 -1; a range below 10 pips is undefined", threshold: "0.70 / 0.30, 10 pips floor, RG-3" }),
  Object.freeze({ id: "gold", family: "commodities", factor_id: "live.f6-gold-delta", fields: ["gold_d5_pct"], rule: "sign of the five-session gold change, inverted: a fall votes +1 USD, a rise -1", threshold: "sign only (MD-1)" }),
  Object.freeze({ id: "equities", family: "cross_asset", factor_id: "live.f10-equity-versus-usd", fields: ["nasdaq100_d5_pct"], rule: "sign of the five-session equity change, inverted: a fall votes +1 USD, a rise -1", threshold: "sign only (MD-1)" }),
  Object.freeze({ id: "fed_bias", family: "event", factor_id: "live.f8-fed-bias", fields: [], rule: "RG-2: hawkish shift +1 USD, dovish shift -1, no change 0; the statement's release must be at or before the cutoff", threshold: "shift label, RG-2" })
]);

/** Every field the twelve votes read, in vocabulary order; fed_bias reads the FOMC archive instead. */
const FIELDS_READ = Object.freeze([
  "us_2y_d5_bps",
  "us_10y_real_d5_bps",
  "us_de_2y_spread_d5_bps",
  "vix_level",
  "vix_d5_chg",
  "gold_d1_pct",
  "usdjpy_d1_pct",
  "usdchf_d1_pct",
  "broad_dollar_d5_pct",
  "fx_eurusd_momentum_1s_pct",
  "fx_usdjpy_momentum_1s_pct",
  "fx_overnight_range_position",
  "fx_overnight_range_pips",
  "gold_d5_pct",
  "nasdaq100_d5_pct"
]);

function finite(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

const sign = (value) => (value > 0 ? 1 : value < 0 ? -1 : 0);
/** The inverted sign of a change: a rise votes against USD and a fall for it. Zero stays zero, not -0. */
const invert = (value) => {
  const signed = sign(value);
  return signed === 0 ? 0 : -signed;
};

function reading(fields, key) {
  const value = finite((fields || {})[key]);
  return { key, value, present: value !== null };
}

/**
 * The two VIX votes and the sign conflict a reader has to be able to see.
 *
 * The thresholds are challenger v0's 25 / 16, which is what MD-1 accepted ("vix_level keeps the 25 / 16 level
 * thresholds of usd-layer1-challenger-v0"). The USD *direction* is the rulebook row's: `live.f1-vix-level` and
 * the decision rules both read high and rising volatility as -1 USD and low and falling as +1, and MD-1's
 * accepted option is named `rulebook_sign_only_for_changes`. Challenger v0 and v1's own vote specs carry the
 * opposite sign (+1 above 25, +1 on a rise). The conflict is recorded here and in the executable's record as
 * an open rule detail, not resolved silently.
 */
const VIX_SIGN = Object.freeze({
  level_above_high: -1,
  level_below_low: 1,
  change_rising: -1,
  change_falling: 1,
  thresholds: "25 / 16, challenger v0 vix_regime (MD-1)",
  direction_source: "rulebook row live.f1-vix-level and config/usd_l1_decision_rules_v1.json#families[risk].signals[vix_level]",
  conflict: "challenger v0 vix_regime votes +1 above 25 and challenger v1 vix_momentum votes +1 on a rise; the rulebook prose and the accepted option name rulebook_sign_only_for_changes state the opposite sign"
});

/** The VIX regime vote: the challenger's 25 / 16 test, read with the rulebook's USD direction. */
function vixLevelVote(value) {
  const challengerSign = usdL1Votes.interpretVote(VIX_REGIME_SPEC, value);
  if (challengerSign === 0) return 0;
  return challengerSign > 0 ? VIX_SIGN.level_above_high : VIX_SIGN.level_below_low;
}

/** RG-5 with MD-3's required legs: absent unless gold, USD/JPY and USD/CHF all have a one-day change. */
function safeHavenVote(fields) {
  const gold = reading(fields, "gold_d1_pct");
  const jpy = reading(fields, "usdjpy_d1_pct");
  const chf = reading(fields, "usdchf_d1_pct");
  const missing = [gold, jpy, chf].filter((input) => !input.present).map((input) => input.key);
  if (missing.length) {
    return {
      vote: null,
      missing,
      confirmation: null,
      why: "MD-3 requires all three one-day changes; a missing leg makes the signal absent"
    };
  }
  const goldWeakening = gold.value <= -SAFE_HAVEN_PCT;
  const goldStrengthening = gold.value >= SAFE_HAVEN_PCT;
  const jpyWeakening = jpy.value >= SAFE_HAVEN_PCT;
  const jpyStrengthening = jpy.value <= -SAFE_HAVEN_PCT;
  let vote = 0;
  if (goldWeakening && jpyWeakening) vote = 1;
  else if (goldStrengthening && jpyStrengthening) vote = -1;
  const confirmation = vote === 0 ? null : vote === 1 ? chf.value >= SAFE_HAVEN_PCT : chf.value <= -SAFE_HAVEN_PCT;
  return { vote, missing: [], confirmation, why: null };
}

/** MD-2: the mean of the EUR/USD mirror (inverted) and the USD/JPY mirror (direct), both required. */
function sessionMomentumVote(fields) {
  const eur = reading(fields, "fx_eurusd_momentum_1s_pct");
  const jpy = reading(fields, "fx_usdjpy_momentum_1s_pct");
  const missing = [eur, jpy].filter((input) => !input.present).map((input) => input.key);
  if (missing.length) {
    return { vote: null, missing, why: "MD-2 names two one-session mirrors; a missing leg makes the signal absent" };
  }
  return { vote: (invert(eur.value) + sign(jpy.value)) / 2, missing: [], why: null };
}

/** RG-3: the position in the overnight range, with the 10-pip floor that makes a narrow range undefined. */
function overnightRangeVote(fields) {
  const position = reading(fields, "fx_overnight_range_position");
  const pips = reading(fields, "fx_overnight_range_pips");
  const missing = [position, pips].filter((input) => !input.present).map((input) => input.key);
  if (missing.length) return { vote: null, missing, why: "the range position or its width is absent at the cutoff" };
  if (pips.value < ruleWiring.MIN_RANGE_PIPS) {
    return {
      vote: null,
      missing: [],
      why: `RG-3 makes a range of ${pips.value} pips undefined: below the frozen ${ruleWiring.MIN_RANGE_PIPS}-pip floor`
    };
  }
  const vote = position.value >= ruleWiring.RANGE_HIGH ? 1 : position.value <= ruleWiring.RANGE_LOW ? -1 : 0;
  return { vote, missing: [], why: null };
}

/**
 * RG-2 from the archived FOMC statements: the latest statement released at or before the cutoff votes its
 * shift label. No statement released before the cutoff means the signal is absent, never neutral (OJ-2).
 */
function fedBiasVote({ cutoffAtUtc = null, archive = null } = {}) {
  const loaded = archive || f8FedBias.loadArchive();
  const label = f8FedBias.labelAsOf(loaded, { cutoffUtc: cutoffAtUtc });
  if (!label || label.available !== true) {
    return {
      vote: null,
      missing: ["f8_fomc_statements"],
      why: (label && label.reason) || "no statement released before the cutoff",
      label: null
    };
  }
  const vote = label.shift === "hawkish_shift" ? 1 : label.shift === "dovish_shift" ? -1 : 0;
  return {
    vote,
    missing: [],
    why: null,
    label: {
      statement_date: label.statement_date,
      released_at_utc: label.released_at_utc,
      age_calendar_days: label.age_calendar_days,
      bias: label.bias,
      shift: label.shift,
      direction: label.direction || null
    }
  };
}

/**
 * All twelve votes for one morning.
 *
 * @param {object} options
 * @param {object} [options.fields] field values keyed by the declared vocabulary
 * @param {string} [options.cutoffAtUtc] the morning's 05:00-London cutoff as a UTC instant
 * @param {object} [options.archive] the F8 archive, loaded if omitted
 * @returns {{version: string, votes: object, readings: object[], absent: object[], usable_signals: number}}
 */
function votesFromFields({ fields = {}, cutoffAtUtc = null, archive = null } = {}) {
  const votes = {};
  const readings = [];
  const absent = [];
  const record = (signal, result, extra = {}) => {
    votes[signal.id] = result.vote;
    readings.push({
      signal: signal.id,
      family: signal.family,
      factor_id: signal.factor_id,
      fields: signal.fields,
      rule: signal.rule,
      threshold: signal.threshold,
      vote: result.vote,
      usable: result.vote !== null,
      missing: result.missing || [],
      why: result.why || null,
      ...extra
    });
    if (result.vote === null) {
      absent.push({
        signal: signal.id,
        family: signal.family,
        factor_id: signal.factor_id,
        missing: result.missing || [],
        why: result.why || "the field is absent at the cutoff"
      });
    }
  };
  for (const signal of SIGNALS) {
    if (signal.id === "fed_bias") {
      record(signal, fedBiasVote({ cutoffAtUtc, archive }));
      continue;
    }
    if (signal.id === "safe_haven") {
      const haven = safeHavenVote(fields);
      record(signal, haven, { confirmation: haven.confirmation });
      continue;
    }
    if (signal.id === "session_momentum") {
      record(signal, sessionMomentumVote(fields));
      continue;
    }
    if (signal.id === "overnight_range") {
      record(signal, overnightRangeVote(fields));
      continue;
    }
    const inputs = signal.fields.map((key) => reading(fields, key));
    const missing = inputs.filter((input) => !input.present).map((input) => input.key);
    if (missing.length) {
      record(signal, { vote: null, missing, why: `a declared field is absent at the cutoff: ${missing.join(", ")}` });
      continue;
    }
    const value = inputs[0].value;
    let vote;
    switch (signal.id) {
      case "us_2y":
      case "real_yield":
      case "relative_front_end":
      case "broad_dollar":
        vote = sign(value);
        break;
      case "vix_level":
        vote = vixLevelVote(value);
        break;
      case "vix_change":
      case "gold":
      case "equities":
        vote = invert(value);
        break;
      default:
        throw new Error(`signal ${signal.id} has no vote rule`);
    }
    record(signal, { vote, missing: [], why: null }, { value });
  }
  const usable = SIGNALS.filter((signal) => votes[signal.id] !== null).length;
  return { version: VERSION, votes, readings, absent, usable_signals: usable, of_signals: SIGNALS.length };
}

/** The RG-4 volatility gate, read from the field the decision file names. */
function volatilityGateFromFields(fields = {}) {
  const ratio = reading(fields, "fx_eurusd_volatility_ratio_60s");
  if (!ratio.present) {
    return {
      gateOpen: null,
      gateStatus: null,
      input: ratio.key,
      value: null,
      why: "the RG-4 ratio is absent at the cutoff, so the gate fails closed"
    };
  }
  const open = ratio.value >= ruleWiring.VOLATILITY_FLOOR;
  return {
    gateOpen: open,
    gateStatus: open ? "open" : "closed",
    input: ratio.key,
    value: ratio.value,
    why: open ? null : `the volatility ratio ${ratio.value} is below the frozen floor ${ruleWiring.VOLATILITY_FLOOR}`
  };
}

/** Signals a family could cast, and the families the decision file defines. */
const SIGNAL_IDS = Object.freeze(SIGNALS.map((signal) => signal.id));
const FAMILY_IDS = Object.freeze(decisionRules.FAMILIES.map((family) => family.id));

module.exports = {
  VERSION,
  MD_BINDING,
  SIGNALS,
  SIGNAL_IDS,
  FAMILY_IDS,
  FIELDS_READ,
  VIX_REGIME_SPEC,
  VIX_SIGN,
  SAFE_HAVEN_PCT,
  sign,
  invert,
  finite,
  vixLevelVote,
  safeHavenVote,
  sessionMomentumVote,
  overnightRangeVote,
  fedBiasVote,
  votesFromFields,
  volatilityGateFromFields
};



