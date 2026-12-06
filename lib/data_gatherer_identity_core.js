"use strict";

/**
 * The identity of one data-gathering assignment, as a pure contract.
 *
 * This file has no filesystem, network or clock dependency, because it is bundled into the n8n Code
 * nodes as well as required by the command line. It is the single place that decides which
 * assignment, candidate, model and period an operation may serve; a second registry is a second
 * answer, so there is not one.
 *
 * Four identities are kept apart on purpose, because they are routinely confused:
 *
 *   user-facing name   "USD 25-factor backtest" / "USD 25-factor model" - what a report says
 *   assignment         `usd-l1-london-pit-conditional` - the folder and the storage key
 *   candidate          `USD-L1-LONDON-PIT-CONDITIONAL` - the adjudication's candidate, as configured
 *   model              `usd-layer1-challenger-v1` - the registered engine model that scores it
 *
 * A fifth identity is the one that must never be used here: candidate `USD-L1-25F-H1-v0.1.0`. Its
 * package declares nine inputs and its screen publishes the coverage counts, and both were once read
 * as if they were this assignment's requirements. They are not. This module refuses such a source by
 * name so that a future edit cannot re-introduce the dependency quietly.
 */

const ASSIGNMENT_DIR = "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2";

/** The single source of truth for the identities this module enforces. */
const EXPECTED = Object.freeze({
  user_facing_backtest: "USD 25-factor backtest",
  user_facing_model: "USD 25-factor model",
  assignment_id: "usd-l1-london-pit-conditional",
  assignment_version: "v0.1.2",
  candidate: "USD-L1-LONDON-PIT-CONDITIONAL",
  model: "usd-layer1-challenger-v1",
  asset: "USD",
  requirements_register: `${ASSIGNMENT_DIR}/requirements.register.json`,
  assignment_config: `${ASSIGNMENT_DIR}/assignment.config.json`,
  confirmed_spec: `${ASSIGNMENT_DIR}/confirmed.spec.json`,
  period: Object.freeze({
    start: "2024-12-01",
    end: "2026-11-30",
    first_eligible_session: "2024-12-02",
    session_starts: 521
  }),
  factor_count: 25,
  requirement_count: 62
});

/**
 * The fields an operation identity has to carry. `window` is the requested period, not the achieved
 * coverage: a sub-window of the assignment period is allowed, a window outside it is refused.
 */
const IDENTITY_FIELDS = Object.freeze([
  "assignment_id",
  "assignment_version",
  "asset",
  "model",
  "requirements_version",
  "requirements_sha256",
  "window"
]);

/**
 * Candidate packages and panels that belong to a different model. A path that matches one of these
 * is refused as a requirements, input-list or readiness source for this assignment.
 *
 * `data/usd-layer1-backtester/...` is deliberately absent: this assignment's own register names
 * those files as `existing_data` (D-01..D-11), so they are evidence references, not requirement
 * sources. The guard is about the *requirements and input list*, not about every file a reader may
 * cite.
 */
const FOREIGN_MODEL_PATHS = Object.freeze([
  /packages\/USD-L1-25F-H1-/i,
  /data\/usd-layer1-backtester\/h1-v1\//i,
  /h1\.coverage/i,
  /backtesting-screen-v1\.json$/i
]);

/** The candidates this entry point must never serve, named so a report can quote them. */
const FOREIGN_MODELS = Object.freeze([
  "usd_candidate_25f_v1",
  "usd-l1-factor-rulebook-v2.0.0-draft",
  "usd_l1_25f_h1",
  "USD-L1-25F-H1-v0.1.0"
]);

class IdentityRefusal extends Error {
  constructor(code, message, detail) {
    super(message);
    this.name = "IdentityRefusal";
    this.code = code;
    this.detail = detail || null;
  }
}

function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  return Number.isFinite(Date.parse(`${value}T00:00:00Z`));
}


/**
 * A requirement, input-list or readiness source for this assignment. Anything belonging to another
 * candidate is refused by name before a byte is read.
 */
function assertOwnRequirementSource(relativePath) {
  const normalised = String(relativePath).replace(/\\/g, "/");
  const foreign = FOREIGN_MODEL_PATHS.find((pattern) => pattern.test(normalised));
  if (foreign) {
    throw new IdentityRefusal(
      "FOREIGN_REQUIREMENTS",
      `${relativePath} belongs to another model's requirements or input list and cannot supply this backtest's required variables`,
      { file: relativePath, pattern: String(foreign) }
    );
  }
  if (FOREIGN_MODELS.includes(String(relativePath).trim())) {
    throw new IdentityRefusal(
      "FOREIGN_REQUIREMENTS",
      `${relativePath} names another model and cannot supply this backtest's required variables`,
      { model: String(relativePath).trim() }
    );
  }
  return true;
}

/** True when the path belongs to another candidate; the inverse of the guard, for tests and reports. */
function isForeignModelPath(relativePath) {
  const normalised = String(relativePath).replace(/\\/g, "/");
  return FOREIGN_MODEL_PATHS.some((pattern) => pattern.test(normalised));
}

/**
 * The entry-point guard.
 *
 * It is strict on purpose. A missing field is a refusal, not something to fill in from a default or
 * from another model: an operation that does not say which assignment, version, model, requirement
 * version and period it serves cannot be checked, so it is not allowed to acquire or write anything.
 */
function assertOperationIdentity(identity, { requested = null } = {}) {
  if (!identity || typeof identity !== "object" || Array.isArray(identity)) {
    throw new IdentityRefusal("MISSING_IDENTITY", "no operation identity was supplied; refusing to start", {
      required: IDENTITY_FIELDS.slice()
    });
  }

  const missing = IDENTITY_FIELDS.filter((field) => {
    if (field === "window") {
      return !identity.window || !isIsoDate(identity.window.start) || !isIsoDate(identity.window.end);
    }
    return !nonEmpty(identity[field]);
  });
  if (missing.length) {
    throw new IdentityRefusal(
      "MISSING_IDENTITY",
      `the operation identity is incomplete (${missing.join(", ")}); an incomplete identity is refused rather than defaulted`,
      { missing, required: IDENTITY_FIELDS.slice(), requested }
    );
  }

  const problems = [];
  if (identity.assignment_id !== EXPECTED.assignment_id) {
    problems.push(["WRONG_ASSIGNMENT", "assignment_id", identity.assignment_id]);
  }
  if (identity.assignment_version !== EXPECTED.assignment_version) {
    problems.push(["WRONG_VERSION", "assignment_version", identity.assignment_version]);
  }
  if (identity.asset !== EXPECTED.asset) problems.push(["WRONG_ASSET", "asset", identity.asset]);
  if (identity.model !== EXPECTED.model) problems.push(["WRONG_MODEL", "model", identity.model]);
  if (identity.candidate !== undefined && identity.candidate !== EXPECTED.candidate) {
    problems.push(["WRONG_CANDIDATE", "candidate", identity.candidate]);
  }
  // The requirement register is versioned with the assignment: the identity names the version and
  // the digest of the file it was read from, so a swapped register cannot pass as this assignment's
  // requirements.
  if (identity.requirements_version !== EXPECTED.assignment_version) {
    problems.push(["WRONG_REQUIREMENTS", "requirements_version", identity.requirements_version]);
  }
  if (!/^[0-9a-f]{64}$/.test(String(identity.requirements_sha256 || ""))) {
    problems.push(["WRONG_REQUIREMENTS", "requirements_sha256", identity.requirements_sha256]);
  }
  const { start, end } = identity.window;
  if (start < EXPECTED.period.start) problems.push(["OUT_OF_PERIOD", "window.start", start]);
  if (end > EXPECTED.period.end) problems.push(["OUT_OF_PERIOD", "window.end", end]);
  if (start > end) problems.push(["OUT_OF_PERIOD", "window", `${start}..${end}`]);

  if (problems.length) {
    const [code, where, found] = problems[0];
    throw new IdentityRefusal(
      code,
      `${where} does not describe ${EXPECTED.assignment_id} ${EXPECTED.assignment_version} for ${EXPECTED.model}: found ${JSON.stringify(found)}`,
      { problems: problems.map(([c, w, f]) => ({ code: c, where: w, found: f })), requested }
    );
  }
  return identity;
}

/**
 * The identity a caller is asking to apply: every field the caller states is checked against the
 * resolved identity, and a partial statement is refused. Nothing is inferred from a conflicting
 * claim, and no claim can silently widen the period.
 */
function applyRequestedIdentity(resolved, requested = {}) {
  const stored = resolved || {};
  const stated = requested || {};
  const fields = ["assignment_id", "assignment_version", "asset", "model", "requirements_version", "requirements_sha256", "window"];
  const statedFields = fields.filter((field) => stated[field] !== undefined && stated[field] !== null);

  if (!statedFields.length) return stored;
  if (statedFields.length !== fields.length) {
    throw new IdentityRefusal(
      "MISSING_IDENTITY",
      `a partial identity was stated (${statedFields.join(", ")}); state all of ${IDENTITY_FIELDS.join(", ")} or none`,
      { stated: statedFields, required: IDENTITY_FIELDS.slice(), requested: stated }
    );
  }

  // Every stated field has to agree with the identity the assignment files resolved to. A digest of
  // the right shape but the wrong value is a different requirement register, not a detail.
  const codes = {
    assignment_id: "WRONG_ASSIGNMENT",
    assignment_version: "WRONG_VERSION",
    asset: "WRONG_ASSET",
    model: "WRONG_MODEL",
    requirements_version: "WRONG_REQUIREMENTS",
    requirements_sha256: "WRONG_REQUIREMENTS",
    window: "OUT_OF_PERIOD"
  };
  for (const field of statedFields) {
    if (JSON.stringify(stated[field]) !== JSON.stringify(stored[field])) {
      throw new IdentityRefusal(
        codes[field],
        `${field} was stated as ${JSON.stringify(stated[field])} but this assignment resolves to ${JSON.stringify(stored[field])}`,
        { field, stated: stated[field], resolved: stored[field], requested: stated }
      );
    }
  }
  return assertOperationIdentity({ ...stored, ...stated }, { requested: stated });
}

/** The operation identity implied by a resolved assignment definition, used by the slice builders. */
function identityFromDefinition(definition, { requirementsSha256 = null } = {}) {
  if (!definition || !definition.assignment) {
    throw new IdentityRefusal("MISSING_IDENTITY", "a slice definition is required to state an identity");
  }
  const period = definition.period || EXPECTED.period;
  return {
    assignment_id: definition.assignment.id,
    assignment_version: definition.assignment.version,
    asset: EXPECTED.asset,
    candidate: EXPECTED.candidate,
    model: EXPECTED.model,
    requirements_version: definition.assignment.version,
    requirements_sha256: requirementsSha256,
    window: { start: period.start, end: period.end }
  };
}

/**
 * The definition a slice is built from has to describe this assignment and this period. The CLI and
 * the n8n runtime both call this before they build a single package, so a definition swapped for
 * another model's cannot reach a provider request or a write.
 */
function assertDefinitionIdentity(definition) {
  if (!definition || typeof definition !== "object") {
    throw new IdentityRefusal("MISSING_IDENTITY", "no slice definition was supplied");
  }
  const assignment = definition.assignment || {};
  const period = definition.period || {};
  const problems = [];
  if (assignment.id !== EXPECTED.assignment_id) {
    problems.push(["WRONG_ASSIGNMENT", "definition.assignment.id", assignment.id]);
  }
  if (assignment.version !== EXPECTED.assignment_version) {
    problems.push(["WRONG_VERSION", "definition.assignment.version", assignment.version]);
  }
  if (period.start !== EXPECTED.period.start) problems.push(["WRONG_PERIOD", "definition.period.start", period.start]);
  if (period.end !== EXPECTED.period.end) problems.push(["WRONG_PERIOD", "definition.period.end", period.end]);
  if (problems.length) {
    const [code, where, found] = problems[0];
    throw new IdentityRefusal(
      code,
      `${where} is ${JSON.stringify(found)}, not ${JSON.stringify(EXPECTED.assignment_id)} ${EXPECTED.assignment_version}`,
      { problems: problems.map(([c, w, f]) => ({ code: c, where: w, found: f })) }
    );
  }
  return true;
}

module.exports = {
  ASSIGNMENT_DIR,
  EXPECTED,
  FOREIGN_MODELS,
  FOREIGN_MODEL_PATHS,
  IDENTITY_FIELDS,
  IdentityRefusal,
  applyRequestedIdentity,
  assertDefinitionIdentity,
  assertOperationIdentity,
  assertOwnRequirementSource,
  identityFromDefinition,
  isForeignModelPath,
  isIsoDate
};

