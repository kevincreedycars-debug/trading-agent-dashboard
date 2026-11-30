'use strict';

// Validates a document-driven data-gatherer assignment package.
// Reads files only; performs no network access and writes nothing.

const fs = require('node:fs');
const path = require('node:path');

const PERIOD_MODES = new Set(['FIXED_RANGE', 'AVAILABILITY_DRIVEN', 'ROLLING']);
const REQUIREMENT_STATUSES = new Set(['FIXED', 'UNRESOLVED', 'CONDITIONAL', 'PROHIBITED']);
const REQUIREMENT_CATEGORIES = new Set([
  'target', 'label', 'session', 'universe', 'clock', 'provenance', 'revision',
  'missing_policy', 'series', 'transform', 'event', 'calendar', 'positioning',
  'text', 'metadata', 'duplicates', 'access', 'storage', 'model_artefact',
  'evaluation', 'leakage'
]);
const OPEN_GATE_STATUSES = new Set([
  'DRAFT', 'REQUIREMENTS_EXTRACTED', 'AWAITING_ASTRA_REVIEW', 'ASTRA_REVIEW_REQUESTED'
]);

function nonEmpty(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const time = Date.parse(String(value) + 'T00:00:00Z');
  return Number.isFinite(time);
}

function readJson(file, label, errors) {
  if (!fs.existsSync(file)) {
    errors.push(`${label}: missing file ${file}`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    errors.push(`${label}: invalid JSON (${error.message})`);
    return null;
  }
}

function checkConfig(config, errors) {
  if (!config) return;
  if (config.schema_version !== 'data-gatherer-assignment-config-v1') {
    errors.push('config: unexpected schema_version');
  }
  for (const key of ['assignment_id', 'assignment_version', 'asset']) {
    if (!nonEmpty(config[key])) errors.push(`config: ${key} is required`);
  }
  if (!config.model || !nonEmpty(config.model.id) || !nonEmpty(config.model.spec_version)) {
    errors.push('config: model.id and model.spec_version are required');
  }
  const period = config.period || {};
  if (!PERIOD_MODES.has(period.mode)) {
    errors.push(`config: period.mode must be one of ${[...PERIOD_MODES].join(', ')}`);
  }
  if (period.mode === 'FIXED_RANGE') {
    if (!isIsoDate(period.start) || !isIsoDate(period.end)) {
      errors.push('config: FIXED_RANGE requires ISO start and end');
    } else if (period.start > period.end) {
      errors.push('config: period.start is after period.end');
    }
  }
  if (period.mode === 'AVAILABILITY_DRIVEN' && (period.start !== null || period.end !== null)) {
    errors.push('config: AVAILABILITY_DRIVEN must leave start and end null');
  }
  const sources = config.sources || {};
  if (nonEmpty(sources.plan_version) && sources.status !== 'CONFIRMED') {
    errors.push('config: a source plan version requires status CONFIRMED');
  }
  if (sources.status === 'CONFIRMED' && !nonEmpty(sources.plan_version)) {
    errors.push('config: CONFIRMED sources require plan_version');
  }
  const licence = config.licence_policy || {};
  if (licence.purchase_authorised !== false) {
    errors.push('config: purchase_authorised must be false in a review-gated assignment');
  }
  if (licence.api_credit_spend_authorised !== false) {
    errors.push('config: api_credit_spend_authorised must be false in a review-gated assignment');
  }
  const gate = config.gate || {};
  if (!OPEN_GATE_STATUSES.has(gate.status) && gate.status !== 'ASTRA_CONFIRMED') {
    errors.push(`config: unknown gate.status ${gate.status}`);
  }
  const forbiddenWhenOpen = [
    'bulk_collection_authorised',
    'source_plan_finalisation_authorised',
    'live_workflow_change_authorised',
    'supabase_schema_change_authorised',
    'historical_data_interface_change_authorised'
  ];
  if (OPEN_GATE_STATUSES.has(gate.status)) {
    for (const key of forbiddenWhenOpen) {
      if (gate[key] !== false) errors.push(`config: gate.${key} must be false while review is open`);
    }
  }
  if (config.target && config.target.status === 'UNRESOLVED' && config.target.source !== null) {
    errors.push('config: an UNRESOLVED target must not carry a source');
  }
}

function checkRegister(register, config, markdown, errors) {
  if (!register) return;
  if (register.schema_version !== 'data-gatherer-requirements-register-v1') {
    errors.push('register: unexpected schema_version');
  }
  if (config) {
    if (register.assignment_id !== config.assignment_id) {
      errors.push('register: assignment_id differs from config');
    }
    if (register.assignment_version !== config.assignment_version) {
      errors.push('register: assignment_version differs from config');
    }
  }
  const doc = register.source_document || {};
  if (!nonEmpty(doc.title)) errors.push('register: source_document.title is required');
  if (!/^[0-9a-f]{64}$/.test(String(doc.sha256 || ''))) {
    errors.push('register: source_document.sha256 must be 64 lowercase hex characters');
  }

  const chains = Array.isArray(register.chains) ? register.chains : [];
  if (!chains.length) errors.push('register: at least one chain is required');
  const chainIds = new Set();
  for (const chain of chains) {
    if (!nonEmpty(chain.id)) errors.push('register: chain without id');
    else if (chainIds.has(chain.id)) errors.push(`register: duplicate chain ${chain.id}`);
    else chainIds.add(chain.id);
    if (!nonEmpty(chain.label) || !nonEmpty(chain.name)) {
      errors.push(`register: chain ${chain.id} needs label and name`);
    }
  }

  const questions = Array.isArray(register.unresolved_questions) ? register.unresolved_questions : [];
  const questionIds = new Set();
  for (const question of questions) {
    if (!nonEmpty(question.id)) errors.push('register: question without id');
    else if (questionIds.has(question.id)) errors.push(`register: duplicate question ${question.id}`);
    else questionIds.add(question.id);
    if (!nonEmpty(question.question)) errors.push(`register: question ${question.id} has no text`);
    if (!Array.isArray(question.blocks) || !question.blocks.length) {
      errors.push(`register: question ${question.id} blocks nothing`);
    }
  }

  const requirements = Array.isArray(register.requirements) ? register.requirements : [];
  if (!requirements.length) errors.push('register: at least one requirement is required');
  const requirementIds = new Set();
  const coveredChains = new Set();
  for (const requirement of requirements) {
    const id = requirement.id;
    if (!nonEmpty(id)) {
      errors.push('register: requirement without id');
      continue;
    }
    if (requirementIds.has(id)) errors.push(`register: duplicate requirement ${id}`);
    requirementIds.add(id);
    if (!Array.isArray(requirement.chains)) {
      errors.push(`register: ${id} needs a chains array`);
    } else {
      for (const chainId of requirement.chains) {
        if (!chainIds.has(chainId)) errors.push(`register: ${id} references unknown chain ${chainId}`);
        else coveredChains.add(chainId);
      }
    }
    if (!REQUIREMENT_CATEGORIES.has(requirement.category)) {
      errors.push(`register: ${id} has unknown category ${requirement.category}`);
    }
    if (!nonEmpty(requirement.statement) || requirement.statement.trim().length < 20) {
      errors.push(`register: ${id} statement is missing or too short`);
    }
    if (!REQUIREMENT_STATUSES.has(requirement.status)) {
      errors.push(`register: ${id} has unknown status ${requirement.status}`);
    }
    if (!Array.isArray(requirement.source_refs) || !requirement.source_refs.length ||
        requirement.source_refs.some(ref => !nonEmpty(ref))) {
      errors.push(`register: ${id} needs at least one document reference`);
    }
    if (requirement.status === 'UNRESOLVED' && requirement.value !== null && requirement.value !== undefined) {
      errors.push(`register: ${id} is UNRESOLVED but carries a value`);
    }
    if (requirement.status === 'FIXED' && (requirement.value === null || requirement.value === undefined)) {
      errors.push(`register: ${id} is FIXED but carries no value`);
    }
    if (requirement.question !== null && requirement.question !== undefined &&
        !questionIds.has(requirement.question)) {
      errors.push(`register: ${id} references unknown question ${requirement.question}`);
    }
  }
  for (const chainId of chainIds) {
    if (!coveredChains.has(chainId)) errors.push(`register: chain ${chainId} has no requirement`);
  }
  for (const question of questions) {
    for (const id of question.blocks || []) {
      if (!requirementIds.has(id)) errors.push(`register: question ${question.id} blocks unknown ${id}`);
    }
  }

  const ambiguities = Array.isArray(register.ambiguities) ? register.ambiguities : [];
  const ambiguityIds = new Set();
  for (const ambiguity of ambiguities) {
    if (!nonEmpty(ambiguity.id)) errors.push('register: ambiguity without id');
    else if (ambiguityIds.has(ambiguity.id)) errors.push(`register: duplicate ambiguity ${ambiguity.id}`);
    else ambiguityIds.add(ambiguity.id);
    if (!nonEmpty(ambiguity.ambiguity)) errors.push(`register: ambiguity ${ambiguity.id} has no text`);
    if (!Array.isArray(ambiguity.affected_requirements) || !ambiguity.affected_requirements.length) {
      errors.push(`register: ambiguity ${ambiguity.id} affects nothing`);
    }
    for (const id of ambiguity.affected_requirements || []) {
      if (!requirementIds.has(id)) {
        errors.push(`register: ambiguity ${ambiguity.id} affects unknown ${id}`);
      }
    }
  }

  const existing = Array.isArray(register.existing_data) ? register.existing_data : [];
  if (!existing.length) errors.push('register: existing data inventory is empty');
  if (!Array.isArray(register.not_authorised) || !register.not_authorised.length) {
    errors.push('register: not_authorised list is empty');
  }

  if (markdown) {
    for (const id of requirementIds) {
      if (!markdown.includes(id)) errors.push(`package: requirement ${id} is not described in the review package`);
    }
    for (const id of chainIds) {
      if (!markdown.includes(id)) errors.push(`package: chain ${id} is not described in the review package`);
    }
    for (const id of questionIds) {
      if (!markdown.includes(id)) errors.push(`package: question ${id} is not described in the review package`);
    }
    for (const id of ambiguityIds) {
      if (!markdown.includes(id)) errors.push(`package: ambiguity ${id} is not described in the review package`);
    }
    for (const entry of existing) {
      if (nonEmpty(entry.id) && !markdown.includes(entry.id)) {
        errors.push(`package: existing-data entry ${entry.id} is not described in the review package`);
      }
    }
    if (config && config.gate && config.gate.status && !markdown.includes(config.gate.status)) {
      errors.push('package: review package does not state the gate status');
    }
  }
}

function checkAssignment(assignmentDir, options = {}) {
  const dir = path.resolve(assignmentDir);
  const packageFile = options.packageFile || path.join(dir, '01_REQUIREMENTS_REVIEW_PACKAGE.md');
  const errors = [];
  const config = readJson(path.join(dir, 'assignment.config.json'), 'config', errors);
  const register = readJson(path.join(dir, 'requirements.register.json'), 'register', errors);
  let markdown = '';
  if (!fs.existsSync(packageFile)) {
    errors.push(`package: missing file ${packageFile}`);
  } else {
    markdown = fs.readFileSync(packageFile, 'utf8');
  }
  checkConfig(config, errors);
  checkRegister(register, config, markdown, errors);
  return {
    ok: errors.length === 0,
    errors,
    dir,
    summary: register ? {
      assignment_id: register.assignment_id,
      assignment_version: register.assignment_version,
      chains: (register.chains || []).length,
      requirements: (register.requirements || []).length,
      questions: (register.unresolved_questions || []).length,
      ambiguities: (register.ambiguities || []).length,
      existing_data: (register.existing_data || []).length,
      gate: config && config.gate ? config.gate.status : null
    } : null
  };
}

function discoverAssignments(rootDir) {
  const base = path.join(path.resolve(rootDir), 'docs', 'data-gatherer', 'assignments');
  if (!fs.existsSync(base)) return [];
  const found = [];
  for (const assignment of fs.readdirSync(base, { withFileTypes: true })) {
    if (!assignment.isDirectory()) continue;
    const assignmentDir = path.join(base, assignment.name);
    for (const version of fs.readdirSync(assignmentDir, { withFileTypes: true })) {
      if (!version.isDirectory()) continue;
      const dir = path.join(assignmentDir, version.name);
      if (fs.existsSync(path.join(dir, 'assignment.config.json'))) found.push(dir);
    }
  }
  return found.sort();
}

module.exports = {
  PERIOD_MODES,
  REQUIREMENT_STATUSES,
  REQUIREMENT_CATEGORIES,
  checkConfig,
  checkRegister,
  checkAssignment,
  discoverAssignments
};
