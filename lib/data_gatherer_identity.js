"use strict";

/**
 * The identity of one data-gathering assignment, resolved from the assignment's own files.
 *
 * The contract itself lives in `lib/data_gatherer_identity_core.js`, which is pure and is bundled
 * into the n8n Code nodes. This file adds the one thing the command line and the inventory builder
 * need and the bundle cannot have: reading the three assignment files and checking them against
 * each other. A file that is missing, or that names a different assignment, version, candidate,
 * asset or period, is a refusal - never a fallback.
 *
 * Nothing here reads the network or the database.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const core = require("./data_gatherer_identity_core");

const { ASSIGNMENT_DIR, EXPECTED, IdentityRefusal } = core;

function sha256OfText(text) {
  return crypto.createHash("sha256").update(text).digest("hex");
}

function readJson(root, relative) {
  const absolute = path.join(root, relative);
  if (!fs.existsSync(absolute)) {
    throw new IdentityRefusal("MISSING_REQUIREMENTS", `${relative} is missing; nothing can be resolved without it`, {
      file: relative
    });
  }
  const text = fs.readFileSync(absolute, "utf8").replace(/^\uFEFF/, "");
  return { file: relative, text, value: JSON.parse(text), sha256: sha256OfText(text) };
}

/**
 * Resolves the assignment's own three files and checks them against each other.
 */
function resolveAssignment({ root = path.resolve(__dirname, "..") } = {}) {
  const config = readJson(root, EXPECTED.assignment_config);
  const register = readJson(root, EXPECTED.requirements_register);
  const spec = readJson(root, EXPECTED.confirmed_spec);

  const problems = [];
  const configValue = config.value;
  const registerValue = register.value;
  const specValue = spec.value;

  if (configValue.assignment_id !== EXPECTED.assignment_id) {
    problems.push(["WRONG_ASSIGNMENT", "assignment.config.json", configValue.assignment_id]);
  }
  if (configValue.assignment_version !== EXPECTED.assignment_version) {
    problems.push(["WRONG_VERSION", "assignment.config.json", configValue.assignment_version]);
  }
  if (configValue.asset !== EXPECTED.asset) {
    problems.push(["WRONG_ASSET", "assignment.config.json", configValue.asset]);
  }
  if (!configValue.model || configValue.model.id !== EXPECTED.candidate) {
    problems.push(["WRONG_CANDIDATE", "assignment.config.json", configValue.model && configValue.model.id]);
  }
  if (registerValue.assignment_id !== EXPECTED.assignment_id) {
    problems.push(["WRONG_ASSIGNMENT", "requirements.register.json", registerValue.assignment_id]);
  }
  if (registerValue.assignment_version !== EXPECTED.assignment_version) {
    problems.push(["WRONG_VERSION", "requirements.register.json", registerValue.assignment_version]);
  }
  if (specValue.assignment_id !== EXPECTED.assignment_id) {
    problems.push(["WRONG_ASSIGNMENT", "confirmed.spec.json", specValue.assignment_id]);
  }
  if (specValue.assignment_version !== EXPECTED.assignment_version) {
    problems.push(["WRONG_VERSION", "confirmed.spec.json", specValue.assignment_version]);
  }

  const period = configValue.period || {};
  const specPeriod = specValue.period || {};
  for (const [field, expected] of Object.entries(EXPECTED.period)) {
    const configured = field === "session_starts" ? period.session_starts : period[field];
    const confirmed = field === "session_starts" ? specValue.session_starts : specPeriod[field];
    if (configured !== expected) problems.push(["WRONG_PERIOD", `assignment.config.json period.${field}`, configured]);
    if (confirmed !== undefined && confirmed !== null && confirmed !== expected) {
      problems.push(["WRONG_PERIOD", `confirmed.spec.json period.${field}`, confirmed]);
    }
  }
  if (Array.isArray(registerValue.chains) && registerValue.chains.length !== EXPECTED.factor_count) {
    problems.push(["WRONG_REQUIREMENTS", "requirements.register.json chains", registerValue.chains.length]);
  }
  if (Array.isArray(registerValue.requirements) && registerValue.requirements.length !== EXPECTED.requirement_count) {
    problems.push(["WRONG_REQUIREMENTS", "requirements.register.json requirements", registerValue.requirements.length]);
  }

  if (problems.length) {
    const [code, where, found] = problems[0];
    throw new IdentityRefusal(
      code,
      `${where} does not describe ${EXPECTED.assignment_id} ${EXPECTED.assignment_version}: found ${JSON.stringify(found)}`,
      { problems: problems.map(([c, w, f]) => ({ code: c, where: w, found: f })) }
    );
  }

  return {
    identity: {
      ...EXPECTED,
      requirements_sha256: register.sha256,
      assignment_config_sha256: config.sha256,
      confirmed_spec_sha256: spec.sha256
    },
    config: configValue,
    register: registerValue,
    spec: specValue,
    files: {
      assignment_config: config.file,
      requirements_register: register.file,
      confirmed_spec: spec.file
    }
  };
}

/**
 * The seven fields an operation has to carry, taken from the resolved assignment. The period is the
 * requested window; `resolveWindow` narrows it and the guard then checks the narrowed value.
 */
function operationIdentityOf(resolved, { window = EXPECTED.period } = {}) {
  const identity = resolved && resolved.identity;
  if (!identity) throw new IdentityRefusal("MISSING_IDENTITY", "resolveAssignment() must run before an identity is stated");
  return {
    assignment_id: identity.assignment_id,
    assignment_version: identity.assignment_version,
    asset: identity.asset,
    candidate: identity.candidate,
    model: identity.model,
    requirements_version: identity.assignment_version,
    requirements_sha256: identity.requirements_sha256,
    window: { start: window.start, end: window.end }
  };
}

module.exports = {
  ...core,
  ASSIGNMENT_DIR,
  EXPECTED,
  IdentityRefusal,
  operationIdentityOf,
  readJson,
  resolveAssignment,
  sha256OfText
};
