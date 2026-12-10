"use strict";

/**
 * The evidence interfaces the engine's documented rule needs, and what can be reconstructed (research only).
 *
 * Three artefacts feed the rule, and each has an owner and a clock:
 *
 *   - the **tape** - closed M5 bars, one instrument, one session, in UTC, bar-open stamped;
 *   - the **ladder** - the marked lines, archived and available *before* the session, with the two hand-marked seeds
 *     and the arithmetic they imply;
 *   - the **setup evidence** - the three leg instants, the arming close, the fill, the exit, and the geometry the
 *     ladder produced.
 *
 * This file states the required fields and checks a dataset against them. It also answers the reconstruction
 * question the acceptance table raised: the rungs are deterministic arithmetic from the archived seed pair, so a
 * pre-session ladder can be rebuilt without a stored snapshot **if** the seed pair (or the published ladder) was
 * archived at or before that session. The seed pair itself is the owner's hand marking and is not derivable from
 * candles; this file refuses to invent it.
 */

const crypto = require("node:crypto");

const EVIDENCE_VERSION = "layer1-engine-evidence-interfaces-v1";
const PRICE_TOLERANCE = 1e-9;
const FIVE_MINUTES_MS = 5 * 60 * 1000;
const TAPE_KINDS = Object.freeze(["mid", "bid_ask"]);
const LEVEL_ROLES = Object.freeze(["seed", "derived"]);

const TAPE_INTERFACE = Object.freeze({
  artefact: "five-minute tape",
  candle_fields: Object.freeze([
    "time_utc (ISO-8601 UTC, the bar's OPEN; closed bars only)",
    "open, high, low, close (numbers, high >= low)",
    "bid_open/bid_high/bid_low/bid_close (numbers; required when kind = bid_ask)",
    "ask_open/ask_high/ask_low/ask_close (numbers; required when kind = bid_ask)",
    "tick_volume (optional integer)",
    "spread_points (optional integer, the bar's median spread)"
  ]),
  provenance_fields: Object.freeze([
    "provider (who produced the bars)",
    "symbol (the provider's exact instrument name)",
    "timeframe (must be M5)",
    "clock (must be UTC)",
    "bar_open_convention (must be true: a bar is stamped at its open)",
    "kind (mid or bid_ask)",
    "window.from_utc / window.to_utc (the requested session window)",
    "retrieved_at_utc (when the collector read them)",
    "source (file, endpoint or query the bars came from)"
  ]),
  rule: "one instrument, one session, closed bars only; a bar at or after the next 05:00 London belongs to the next session",
  required_provenance: Object.freeze([
    "provider",
    "symbol",
    "timeframe",
    "clock",
    "bar_open_convention",
    "kind",
    "window",
    "retrieved_at_utc",
    "source"
  ])
});

const LADDER_INTERFACE = Object.freeze({
  artefact: "pre-setup level ladder",
  level_fields: Object.freeze([
    "price (number)",
    "role (seed or derived)",
    "kind (l2l)",
    "timeframe (H1 for the marked chart)",
    "marked_at_utc (when the owner marked it)",
    "available_at_utc (when the line became usable; must be at or before the session cutoff)",
    "marked_by (who marked or duplicated it)",
    "spacing_price / spacing_points (on derived lines)",
    "anchor_high / anchor_low (the seed pair the line was copied from)"
  ]),
  provenance_fields: Object.freeze([
    "instrument",
    "source",
    "artifact (path or commit the ladder was read from)",
    "marked_at_utc / available_at_utc",
    "seed_high / seed_low",
    "spacing_price / point",
    "steps_above / steps_below (how many rungs the archive copied each way)"
  ]),
  rule:
    "every level must be available at or before the cutoff; a derived line is the seed distance repeated, and a " +
    "ladder that does not reproduce from its declared seeds is refused rather than traded",
  required_provenance: Object.freeze([
    "instrument",
    "source",
    "artifact",
    "marked_at_utc",
    "available_at_utc",
    "seed_high",
    "seed_low",
    "spacing_price",
    "point",
    "steps_above",
    "steps_below"
  ])
});

const SETUP_INTERFACE = Object.freeze({
  artefact: "setup evidence",
  fields: Object.freeze([
    "line (the marked line that was reclaimed)",
    "side (long or short)",
    "legs.held_at_utc / legs.left_at_utc / legs.reclaimed_at_utc (closed M5 closes, in order)",
    "armed_at_utc (the reclaim close; the limit exists only after it)",
    "fill_at_utc (null when never filled)",
    "exit_at_utc (null when never filled)",
    "entry / stop / target / risk / reward / r_multiple",
    "outcome (target, stop, open or no_fill)",
    "r_gross",
    "cancel (null, or {reason, at_utc})",
    "provenance.rule_version / tape_digest / ladder_digest / session"
  ])
});

function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function digest(value) {
  return crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function stable(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`;
}

function stableDigest(value) {
  return crypto.createHash("sha256").update(stable(value)).digest("hex");
}

function roundTo(value, digits) {
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Rebuild a ladder from the archived seed pair.
 *
 * `steps` is the set of integer multiples of the spacing that carry a line: 0 is the high seed, -1 the low seed,
 * positive values above, negative below. The current published file has gaps where rungs were removed, so a set is
 * the honest input; `stepsAbove`/`stepsBelow` remain a convenience for a contiguous duplication. The seeds are inputs:
 * this function has no way to choose them, which is the whole distinction between the algorithm (deterministic) and
 * the marking (the owner's).
 */
function reconstructLadder({
  seedHigh,
  seedLow,
  spacingPrice = null,
  steps = null,
  stepsAbove = 0,
  stepsBelow = 0,
  digits = 2
} = {}) {
  if (!finite(seedHigh) || !finite(seedLow)) {
    throw new Error("a ladder cannot be reconstructed without the two hand-marked seed prices");
  }
  if (!(seedHigh > seedLow)) throw new Error("the high seed must be above the low seed");
  const spacing = finite(spacingPrice) ? spacingPrice : seedHigh - seedLow;
  if (!(spacing > 0)) throw new Error("the seed distance must be positive");
  if (!Number.isInteger(digits) || digits < 0 || digits > 8) {
    throw new Error("digits must be a whole number between 0 and 8");
  }
  let selected = null;
  if (Array.isArray(steps)) {
    selected = Array.from(new Set(steps.map((step) => Number(step))));
    if (selected.some((step) => !Number.isInteger(step))) throw new Error("every step must be a whole number");
    selected.sort((left, right) => left - right);
  } else {
    if (!Number.isInteger(stepsAbove) || stepsAbove < 0) throw new Error("stepsAbove must be a whole number >= 0");
    if (!Number.isInteger(stepsBelow) || stepsBelow < 0) throw new Error("stepsBelow must be a whole number >= 0");
    selected = [];
    for (let step = -(stepsBelow + 1); step <= stepsAbove; step += 1) selected.push(step);
  }
  return selected.map((step) => ({
    price: roundTo(seedHigh + step * spacing, digits),
    role: step === 0 || step === -1 ? "seed" : "derived",
    step,
    anchor_high: roundTo(seedHigh, digits),
    anchor_low: roundTo(seedLow, digits),
    spacing_price: roundTo(spacing, digits)
  }));
}

function samePrices(left, right) {
  if (left.length !== right.length) return false;
  const a = left.map((level) => (typeof level === "number" ? level : level.price)).slice().sort((x, y) => x - y);
  const b = right.map((level) => (typeof level === "number" ? level : level.price)).slice().sort((x, y) => x - y);
  return a.every((price, index) => Math.abs(price - b[index]) <= PRICE_TOLERANCE);
}

function digitsFromPoint(point) {
  if (!finite(point) || point <= 0) return null;
  if (point >= 1) return 0;
  // 0.01 -> 2, 0.00001 -> 5; the epsilon keeps 1e-5 from rounding up to 6.
  const digits = Math.ceil(-Math.log10(point) - 1e-9);
  return digits >= 0 && digits <= 8 ? digits : null;
}

function isStamped(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

/** The ladder as the rule reads it: every line available before the cutoff, and reproducible from its own seeds. */
function validateLadder({ declared = {}, provenance = null, cutoffAtUtc = null } = {}) {
  const problems = [];
  const raw = Array.isArray(declared.levels) ? declared.levels : null;
  const levels = raw
    ? raw.map((level) => (typeof level === "number" ? { price: level, role: null } : level))
    : null;
  if (!levels || levels.length < 2) problems.push("the market declares fewer than two ladder lines");
  if (!finite(declared.point) || declared.point <= 0) problems.push("the market declares no positive grid point");
  if (!provenance || typeof provenance !== "object") {
    problems.push("the ladder carries no provenance block; a level with no owner or clock is not evidence");
    return { ok: false, problems, digest: null, reconstructed: null };
  }
  for (const field of LADDER_INTERFACE.required_provenance) {
    if (provenance[field] === undefined || provenance[field] === null || provenance[field] === "") {
      problems.push(`the ladder provenance carries no ${field}`);
    }
  }
  if (!isStamped(provenance.available_at_utc)) problems.push("the ladder carries no parseable available_at_utc");
  if (cutoffAtUtc && isStamped(provenance.available_at_utc) && Date.parse(provenance.available_at_utc) > Date.parse(cutoffAtUtc)) {
    problems.push(
      `the ladder became available at ${provenance.available_at_utc}, after the session cutoff ${cutoffAtUtc}; a ` +
        "level read after the cutoff is not pre-setup evidence"
    );
  }
  for (const [index, level] of (levels || []).entries()) {
    if (!level || !finite(level.price)) problems.push(`ladder line ${index} carries no finite price`);
    else if (level.role !== null && !LEVEL_ROLES.includes(level.role)) {
      problems.push(`ladder line ${level.price} declares role ${JSON.stringify(level.role)}`);
    }
    if (level && level.available_at_utc !== undefined && !isStamped(level.available_at_utc)) {
      problems.push(`ladder line ${level.price} carries an unparseable available_at_utc`);
    }
    if (level && level.available_at_utc && cutoffAtUtc && Date.parse(level.available_at_utc) > Date.parse(cutoffAtUtc)) {
      problems.push(`ladder line ${level.price} became available after the cutoff`);
    }
  }
  let reconstructed = null;
  let steps = [];
  const notes = [];
  try {
    const spacing = finite(provenance.spacing_price) ? provenance.spacing_price : provenance.seed_high - provenance.seed_low;
    const digits = digitsFromPoint(provenance.point || declared.point);
    const tolerance = 0.5 * 10 ** -(digits === null ? 2 : digits) + PRICE_TOLERANCE;
    steps = (levels || []).map((level) => Math.round((level.price - provenance.seed_high) / spacing));
    for (const [index, level] of (levels || []).entries()) {
      if (!finite(level.price)) continue;
      const expected = provenance.seed_high + steps[index] * spacing;
      if (Math.abs(level.price - expected) > tolerance) {
        problems.push(
          `ladder line ${level.price} is not on the seed grid (${provenance.seed_low} / ${provenance.seed_high}, ` +
            `spacing ${spacing}); the nearest step ${steps[index]} would be ${roundTo(expected, digits)}`
        );
      }
      const expectedRole = steps[index] === 0 || steps[index] === -1 ? "seed" : "derived";
      if (level.role && level.role !== expectedRole) {
        problems.push(`ladder line ${level.price} declares role ${level.role} but sits at step ${steps[index]}`);
      }
    }
    if (Array.isArray(provenance.steps)) {
      const declaredSteps = provenance.steps.map((step) => Number(step)).sort((left, right) => left - right);
      const observed = Array.from(new Set(steps)).sort((left, right) => left - right);
      if (declaredSteps.join(",") !== observed.join(",")) {
        problems.push("the ladder's declared step set is not the step set its lines occupy");
      }
      reconstructed = reconstructLadder({
        seedHigh: provenance.seed_high,
        seedLow: provenance.seed_low,
        spacingPrice: spacing,
        steps: declaredSteps,
        digits
      });
      if (!samePrices(levels, reconstructed)) problems.push("the declared ladder does not reproduce from its step set");
    } else {
      const contiguous = [];
      for (let step = Math.min(...steps); step <= Math.max(...steps); step += 1) contiguous.push(step);
      const missing = contiguous.filter((step) => !steps.includes(step));
      if (missing.length > 0) {
        notes.push(
          `the ladder carries ${missing.length} removed rung(s) at steps [${missing.join(", ")}], so it cannot be ` +
            "rebuilt from the seed pair and step counts alone; the step set (or the archived ladder) is the artefact"
        );
      }
      reconstructed = reconstructLadder({
        seedHigh: provenance.seed_high,
        seedLow: provenance.seed_low,
        spacingPrice: spacing,
        steps: Array.from(new Set(steps)).sort((left, right) => left - right),
        digits
      });
      if (!samePrices(levels, reconstructed)) problems.push("the declared ladder does not reproduce from its own step set");
    }
  } catch (error) {
    problems.push(`the ladder cannot be reconstructed: ${error.message}`);
  }
  return {
    ok: problems.length === 0,
    problems,
    notes,
    steps: steps.slice().sort((left, right) => left - right),
    digest: levels ? stableDigest(levels) : null,
    reconstructed
  };
}

/** The tape as the rule reads it: closed M5 bars in UTC, one instrument, one session. */
function validateTape({ declared = {}, provenance = null, session = null } = {}) {
  const problems = [];
  const candles = Array.isArray(declared.candles) ? declared.candles : null;
  if (!candles || candles.length === 0) problems.push("the market declares no candles");
  if (!provenance || typeof provenance !== "object") {
    problems.push("the tape carries no provenance block; bars with no owner or clock are not evidence");
    return { ok: false, problems, digest: null };
  }
  for (const field of TAPE_INTERFACE.required_provenance) {
    if (provenance[field] === undefined || provenance[field] === null || provenance[field] === "") {
      problems.push(`the tape provenance carries no ${field}`);
    }
  }
  if (provenance.timeframe !== "M5") problems.push(`the tape timeframe is ${JSON.stringify(provenance.timeframe)}, not M5`);
  if (provenance.clock !== "UTC") problems.push(`the tape clock is ${JSON.stringify(provenance.clock)}, not UTC`);
  if (provenance.bar_open_convention !== true) problems.push("the tape does not declare bar_open_convention: true");
  if (!TAPE_KINDS.includes(provenance.kind)) problems.push(`the tape kind ${JSON.stringify(provenance.kind)} is not mid or bid_ask`);
  if (!isStamped(provenance.retrieved_at_utc)) problems.push("the tape carries no parseable retrieved_at_utc");
  let previous = null;
  let outside = 0;
  for (const [index, candle] of (candles || []).entries()) {
    if (!candle || typeof candle !== "object") {
      problems.push(`candle ${index} is not an object`);
      continue;
    }
    for (const field of ["open", "high", "low", "close"]) {
      if (!finite(candle[field])) problems.push(`candle ${index} carries no finite ${field}`);
    }
    if (finite(candle.high) && finite(candle.low) && candle.high < candle.low) {
      problems.push(`candle ${index} high is below its low`);
    }
    const stamp = Date.parse(candle.time_utc || "");
    if (!Number.isFinite(stamp)) {
      problems.push(`candle ${index} carries no parseable time_utc`);
      continue;
    }
    if (previous !== null) {
      if (stamp <= previous) problems.push(`candle ${index} is not after the candle before it`);
      else if ((stamp - previous) % FIVE_MINUTES_MS !== 0) problems.push(`candle ${index} is not on the five-minute grid`);
    }
    previous = stamp;
    if (provenance.kind === "bid_ask") {
      for (const side of ["bid", "ask"]) {
        for (const field of ["open", "high", "low", "close"]) {
          if (!finite(candle[`${side}_${field}`])) problems.push(`candle ${index} carries no ${side}_${field} on a bid_ask tape`);
        }
      }
    }
    if (session && session.cutoff_at_utc && session.endpoint_at_utc) {
      if (stamp < Date.parse(session.cutoff_at_utc) || stamp >= Date.parse(session.endpoint_at_utc)) outside += 1;
    }
  }
  return {
    ok: problems.length === 0,
    problems,
    outside_session: outside,
    digest: candles ? stableDigest(candles) : null
  };
}

/** One setup's evidence, from the path the rule produced, with the digests it was read against. */
function setupEvidence({ path, ruleVersion, tapeDigest = null, ladderDigest = null, session = null } = {}) {
  if (!path || typeof path !== "object") throw new Error("a setup evidence record needs a path");
  return {
    line: path.line,
    side: path.direction,
    legs: {
      held_at_utc: path.reclaim ? path.reclaim.held_at_utc : null,
      left_at_utc: path.reclaim ? path.reclaim.left_at_utc : null,
      reclaimed_at_utc: path.reclaim ? path.reclaim.reclaimed_at_utc : null
    },
    armed_at_utc: path.armed_at_utc,
    fill_at_utc: path.fill_at_utc || null,
    exit_at_utc: path.exit_at_utc || null,
    entry: path.entry,
    stop: path.stop,
    target: path.target,
    risk: path.risk,
    reward: path.reward,
    r_multiple: path.r_multiple,
    outcome: path.outcome,
    r_gross: path.r_gross,
    cancel: path.cancelled ? { reason: path.cancelled.reason, at_utc: path.cancelled.at_utc } : null,
    provenance: {
      rule_version: ruleVersion || path.rule_version || null,
      tape_digest: tapeDigest,
      ladder_digest: ladderDigest,
      session: session
        ? {
            date: session.date || null,
            cutoff_at_utc: session.cutoff_at_utc || null,
            endpoint_at_utc: session.endpoint_at_utc || null
          }
        : null
    }
  };
}

function interfaces() {
  return {
    version: EVIDENCE_VERSION,
    tape: TAPE_INTERFACE,
    ladder: LADDER_INTERFACE,
    setup: SETUP_INTERFACE,
    reconstruction: {
      deterministic: "each rung's price, given the archived seed pair, the spacing and the integer step it occupies",
      not_deterministic:
        "the seed pair (the owner's hand marking on the H1 chart) and the step set (which rungs exist). The published " +
        "file carries removed rungs, so a contiguous count is not enough",
      rule:
        "a pre-session ladder can be rebuilt from an archived seed pair plus its step set without a stored candle " +
        "snapshot; if neither the seed pair nor the ladder was archived at or before the session, that session's " +
        "ladder cannot be reconstructed and must be archived prospectively rather than inferred from the tape or " +
        "from today's marking"
    }
  };
}

module.exports = {
  EVIDENCE_VERSION,
  PRICE_TOLERANCE,
  FIVE_MINUTES_MS,
  TAPE_KINDS,
  LEVEL_ROLES,
  TAPE_INTERFACE,
  LADDER_INTERFACE,
  SETUP_INTERFACE,
  digest,
  stableDigest,
  digitsFromPoint,
  reconstructLadder,
  samePrices,
  validateTape,
  validateLadder,
  setupEvidence,
  interfaces
};
