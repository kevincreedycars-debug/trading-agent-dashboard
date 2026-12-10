"use strict";

/**
 * The selected USD Layer 1 model, `USD-L1-25F-H1-v0.1.0`, as a shared adapter (research only).
 *
 * The rules are not restated here. This module loads the model package's own `models.js`, calls its own
 * `decide`, and only adds the two things a shared caller needs:
 *
 *   1. **Identity.** One key (`usd_l1_25f_h1`), one version, one source path, so a run record, a
 *      comparison and a readiness page name the same model instead of describing a lookalike.
 *   2. **The presence gate.** The package reads nine declared inputs. A missing input is *not* a zero
 *      vote: `decide` would compare `undefined` against a threshold, take the neutral branch and report a
 *      directional call built from absent data. So absence is detected here, before the model is called,
 *      and the morning is refused with the missing keys named.
 *
 * `evaluate` is the declared model: it needs the release calendar, and without one it blocks. That is the
 * package's own rule ("a missing calendar blocks the analysis"), not an extra one.
 *
 * `directional` is the same arithmetic without the calendar gate, for the research replay that has to
 * report what the book thinks on a morning whose release schedule is not staged. It can never set
 * `trade: true`: the trade flag stays inside `decide`, where the calendar is required. A caller that uses
 * `directional` is reporting a direction, never a trade.
 *
 * Nothing here reads the network, the filesystem at run time, or a production path.
 */

const pkg = require("../../packages/USD-L1-25F-H1-v0.1.0/models");
const declaredInputs = require("../../packages/USD-L1-25F-H1-v0.1.0/inputs.json");

const KEY = "usd_l1_25f_h1";
const VERSION = pkg.candidate.version;
const PACKAGE_DIR = "backtester/packages/USD-L1-25F-H1-v0.1.0";
const SOURCE = `${PACKAGE_DIR}/models.js`;

/** The nine declared inputs, in declaration order. */
const INPUT_KEYS = Object.freeze(Object.keys(declaredInputs));
/** The eight that form a score. The calendar gates the trade, it does not vote. */
const SCORING_KEYS = Object.freeze(INPUT_KEYS.filter((key) => key !== "calendar"));

/**
 * Panel names this project already stores for the same quantity.
 *
 * These are aliases, not substitutions: each one names the same instrument and the same window the
 * package declares. `ice` has no alias, because the panel's `broad_dollar_d5_pct` is FRED DTWEXBGS and
 * stands in for a different basket - which is why the ice input reads the DXY.cash evidence bundle and
 * never the panel.
 */
const PANEL_ALIASES = Object.freeze({
  vix: Object.freeze(["vix_level"]),
  front: Object.freeze(["us_2y_d5_bps"]),
  spread: Object.freeze(["us_de_2y_spread_d5_bps"]),
  real: Object.freeze(["us_10y_real_d5_bps"]),
  broad: Object.freeze(["broad_dollar_d5_pct"]),
  ice: Object.freeze([]),
  gold: Object.freeze(["gold_d5_pct"]),
  qqq: Object.freeze(["nasdaq100_d5_pct"])
});

function finite(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** Resolve the declared keys from an explicit value map, then from the panel aliases. */
function resolveInputs(values = {}) {
  const resolved = {};
  const missing = [];
  const from = {};
  for (const key of INPUT_KEYS) {
    let value = finite(values[key]);
    let source = value === null ? null : "declared_key";
    if (value === null) {
      for (const alias of PANEL_ALIASES[key] || []) {
        const candidate = finite(values[alias]);
        if (candidate !== null) {
          value = candidate;
          source = alias;
          break;
        }
      }
    }
    if (value === null) missing.push(key);
    else {
      resolved[key] = value;
      from[key] = source;
    }
  }
  return { values: resolved, missing, from, present: INPUT_KEYS.length - missing.length };
}

/**
 * The declared model, gate first.
 *
 * Returns a record shaped for the backtest controller (`direction`, `conviction`, `raw_score`,
 * `missing_inputs`, `reason`). A refusal carries no direction and no conviction, so a blocked morning can
 * never be scored as a call.
 */
function evaluate({ date = null, values = {} } = {}) {
  const input = resolveInputs(values);
  const base = {
    model: KEY,
    version: VERSION,
    date,
    direction: "NO_CALL",
    direction_label: "NO_CALL",
    conviction: null,
    raw_score: null,
    usable_mechanisms: input.present,
    agreement: null,
    participation: null,
    missing_inputs: input.missing,
    inputs_from: input.from,
    trade: false,
    trace: null
  };
  if (input.missing.includes("calendar")) {
    return {
      ...base,
      status: "blocked",
      reason:
        "the release calendar is not staged, and the declared model blocks the analysis without a complete " +
        "archived schedule of the BLS, BEA and Federal Reserve releases it names",
      blocked_by: "calendar"
    };
  }
  if (input.missing.length) {
    return {
      ...base,
      status: "blocked",
      reason: `a declared input is absent at the cutoff: ${input.missing.join(", ")}; it is never filled and never votes as zero`,
      blocked_by: input.missing[0]
    };
  }
  const decision = pkg.candidate.decide(input.values);
  if (decision.status === "blocked") {
    return {
      ...base,
      status: "blocked",
      reason: (decision.trace || []).join("; ") || "the model refused the morning",
      trace: decision.trace
    };
  }
  const trace = decision.trace || {};
  return {
    ...base,
    status: decision.status,
    direction: decision.direction || "NO_CALL",
    direction_label: decision.direction || "NO_CALL",
    conviction: Number.isFinite(decision.conviction) ? decision.conviction : null,
    raw_score: Number.isFinite(trace.score) ? trace.score : null,
    agreement: Number.isFinite(trace.score) ? Math.abs(trace.score) : null,
    participation: input.present / INPUT_KEYS.length,
    trade: decision.trade === true,
    families: trace.families || null,
    trace
  };
}

/**
 * The directional layer, for a replay whose release calendar is not staged.
 *
 * Same votes, same families, same deadband, same bands - and no trade, ever. The returned record says so
 * in a field rather than in a comment, so a consumer cannot mistake it for the declared model's answer.
 */
function directional({ date = null, values = {} } = {}) {
  const input = resolveInputs(values);
  const missing = SCORING_KEYS.filter((key) => !Number.isFinite(input.values[key]));
  if (missing.length) {
    return {
      model: KEY,
      version: VERSION,
      date,
      status: "insufficient_data",
      direction: "NO_CALL",
      conviction: null,
      score: null,
      trade: false,
      calendar_gate_applied: false,
      missing_inputs: missing,
      reason: `a scoring input is absent at the cutoff: ${missing.join(", ")}`,
      inputs_from: input.from
    };
  }
  if (!(input.values.vix > 0)) {
    return {
      model: KEY,
      version: VERSION,
      date,
      status: "insufficient_data",
      direction: "NO_CALL",
      conviction: null,
      score: null,
      trade: false,
      calendar_gate_applied: false,
      missing_inputs: ["vix"],
      reason: "the VIX reading is not a positive level",
      inputs_from: input.from
    };
  }
  const scored = pkg.candidate.score(input.values);
  return {
    model: KEY,
    version: VERSION,
    date,
    status: scored.abstain ? "abstained" : "directional",
    direction: scored.abstain ? "NO_CALL" : scored.net > 0 ? "BULLISH" : "BEARISH",
    conviction: scored.band,
    score: scored.net,
    votes: scored.votes,
    families: scored.families,
    // Stated per record: the direction above is the model's arithmetic, the trade flag is not available
    // because the calendar gate that `decide` requires has not been satisfied.
    trade: false,
    calendar_gate_applied: false,
    missing_inputs: [],
    reason: scored.abstain ? "the VIX gate or the 0.20 deadband produced a valid abstention" : null,
    inputs_from: input.from
  };
}

module.exports = {
  KEY,
  VERSION,
  SOURCE,
  PACKAGE_DIR,
  INPUT_KEYS,
  SCORING_KEYS,
  PANEL_ALIASES,
  resolveInputs,
  evaluate,
  directional
};
