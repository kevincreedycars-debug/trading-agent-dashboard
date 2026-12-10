"use strict";

/**
 * The documented L2L reclaim, walked over one market's declared tape (research only).
 *
 * `l2l_reclaim.js` is the rule; this file is the join between it and the engine's per-market contract. It does not
 * add a reading of its own:
 *
 *   - the trade direction is the engine's own mapping (`trade_path_run.directionFor`: the call and the market's
 *     declared sign), passed in rather than re-derived here;
 *   - the watched lines are `reclaim_lines` when the dataset declares them, otherwise every line of the rule's
 *     ladder; a line that is not on that ladder is refused, never snapped;
 *   - the grid point is the instrument's declared `point`; without it there is no "one point" and the market is
 *     refused rather than given a default;
 *   - the arming mode is the dataset's declaration unless the run names one. The choice between one setup per pair
 *     and independent setups per line is not settled (see `l2l_reclaim.UNRESOLVED`), so a run-level scope is bound
 *     into the run's identity and reported with its source rather than edited into the fixture: the dataset keeps
 *     saying what it declares, and the result says which scope actually armed the setups.
 *
 * The returned shape is the one `trade_path_run` already consumes (`paths`, `refused`, `setups_declared`, `ladder`),
 * plus the reclaim evidence: every armed event with its three leg instants, so a reader can check the sequence rather
 * than take the outcome on trust.
 */

const reclaim = require("../../../lib/layer1_backtesting/l2l_reclaim");
const evidence = require("./evidence_interfaces");

const DOCUMENTED_RUN_VERSION = "layer1-engine-documented-l2l-v1";
const MODULE_RULES = Object.freeze({
  documented_reclaim_5r: reclaim.RULES.documented_reclaim_5r,
  documented_reclaim_3r: reclaim.RULES.documented_reclaim_3r
});

function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function ruleFor(simulation) {
  const rule = MODULE_RULES[String(simulation)];
  if (!rule) throw new Error(`unknown documented simulation ${JSON.stringify(String(simulation))}`);
  return rule;
}

/**
 * One market's documented setups on one morning.
 *
 * @returns {{market, paths, refused, setups_declared, ladder, documented}}
 */
function runDocumentedMarket({ market, declared = {}, rule, session, direction = null, arming = null }) {
  const refused = [];
  const paths = [];
  // The scope a run names is configuration, not a dataset edit: an unrecognised value is refused with both sides
  // reported, and the dataset's own declaration is left exactly as it was.
  const requestedArming = arming === undefined || arming === null ? null : String(arming);
  if (requestedArming !== null && !reclaim.ARMING_MODES.includes(requestedArming)) {
    refused.push({
      market,
      code: "arming_unknown",
      problem:
        `unknown arming scope ${JSON.stringify(requestedArming)}; expected one of ` +
        `${reclaim.ARMING_MODES.join(", ")}, and the run asks for it before a setup is armed`
    });
    return { market, paths, refused, setups_declared: 0, ladder: null, documented: null };
  }
  if (!finite(declared.point) || declared.point <= 0) {
    refused.push({
      market,
      code: "point_undeclared",
      problem:
        "the market declares no positive `point`, so 'one point past the line' and the stop's one-point floor cannot " +
        "be evaluated; a grid point is evidence, not a default"
    });
    return { market, paths, refused, setups_declared: 0, ladder: null, documented: null };
  }
  if (!Array.isArray(declared.levels) || declared.levels.length === 0) {
    refused.push({ market, code: "ladder_missing", problem: "the market declares no level ladder" });
    return { market, paths, refused, setups_declared: 0, ladder: null, documented: null };
  }
  if (!direction) {
    refused.push({
      market,
      code: "no_direction",
      problem:
        "the trade direction could not be derived from the call and the market's declared sign, so no reclaim side " +
        "can be read"
    });
    return { market, paths, refused, setups_declared: 0, ladder: null, documented: null };
  }
  let result = null;
  const declaredArming = declared.arming || "per_line";
  try {
    result = reclaim.simulateReclaims({
      session,
      candles: declared.candles,
      levels: declared.levels,
      point: declared.point,
      rule,
      arming: requestedArming || declaredArming,
      lines: Array.isArray(declared.reclaim_lines) ? declared.reclaim_lines : null,
      direction
    });
  } catch (error) {
    refused.push({ market, code: "path_refused", problem: error.message });
    return { market, paths, refused, setups_declared: 0, ladder: null, documented: null };
  }
  for (const refusal of result.refusals) refused.push(Object.assign({ market }, refusal));
  const tapeDigest = evidence.stableDigest(declared.candles);
  const ladderDigest = evidence.stableDigest(result.ladder);
  for (const path of result.paths) {
    paths.push(
      Object.assign({}, path, {
        evidence: evidence.setupEvidence({
          path,
          ruleVersion: result.rule.version,
          tapeDigest,
          ladderDigest,
          session
        })
      })
    );
  }
  return {
    market,
    paths,
    refused,
    setups_declared: result.events.length,
    ladder: result.ladder,
    documented: {
      version: DOCUMENTED_RUN_VERSION,
      rule: result.rule,
      direction,
      arming: result.arming,
      arming_source: requestedArming === null ? "dataset" : "run",
      declared_arming: declaredArming,
      arming_modes: result.arming_modes,
      unresolved: result.unresolved,
      watched: result.watched,
      session_bound: result.session_bound,
      events: result.events.map((event) => ({
        side: event.side,
        line: event.line,
        held_at_utc: event.held_at_utc,
        left_at_utc: event.left_at_utc,
        reclaimed_at_utc: event.armed_at_utc,
        armed_at_utc: event.armed_at_utc
      })),
      taken: result.taken
    }
  };
}

module.exports = {
  DOCUMENTED_RUN_VERSION,
  MODULE_RULES,
  ruleFor,
  runDocumentedMarket
};
