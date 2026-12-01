'use strict';

// Validates a document-driven data-gatherer assignment package.
// Reads files only; performs no network access and writes nothing.

const fs = require('node:fs');
const path = require('node:path');
const {
  SESSION_STATUS_SCHEMA_VERSION,
  SESSION_STATUS_FIELDS,
  SESSION_STATUS_FIELD_NAMES,
  allSessionStatusCombinations,
  validateSessionStatus
} = require('./data_gatherer_session_status');

const PERIOD_MODES = new Set([
  'FIXED_RANGE', 'AVAILABILITY_DRIVEN', 'ROLLING', 'REQUESTED_RANGE_PENDING_CONFIRMATION'
]);
const REQUIREMENT_STATUSES = new Set(['FIXED', 'UNRESOLVED', 'CONDITIONAL', 'PROHIBITED']);
const REVIEW_OUTCOMES = new Set(['ACCEPT', 'ACCEPT_WITH_CORRECTIONS', 'REJECT']);
const REVIEW_DISPOSITIONS = new Set([
  'ACCEPTED', 'CORRECTED', 'OPERATIONALISED', 'PRIORITISED',
  'OPEN', 'OPEN_PRIORITY', 'PARTIALLY_RESOLVED', 'PROPOSED_PENDING_CONFIRMATION',
  'RESOLVED_BY_SCOPE', 'RESOLVED', 'RETAINED_UNRESOLVED'
]);
const REVIEW_ATTRIBUTIONS = new Set([
  'ADJUDICATOR', 'OWNER_INSTRUCTION', 'PROPOSED_IMPLEMENTATION_DECISION'
]);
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

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sameMembers(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
  const a = [...new Set(left)].sort();
  const b = [...new Set(right)].sort();
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function checkReviewScope(review, errors) {
  if (!isPlainObject(review) || review.outcome !== 'ACCEPT_WITH_CORRECTIONS') return;
  if (review.source_approval !== false) {
    errors.push('config: ACCEPT_WITH_CORRECTIONS must record source_approval false');
  }
  const scope = review.confirmation_scope;
  if (!isPlainObject(scope)) {
    errors.push('config: ACCEPT_WITH_CORRECTIONS requires a confirmation_scope object');
    return;
  }
  const confirms = scope.confirms;
  const doesNotConfirm = scope.does_not_confirm;
  if (!Array.isArray(confirms) || !confirms.includes('REQUIREMENTS_EXTRACTION')) {
    errors.push('config: review confirmation_scope.confirms must include REQUIREMENTS_EXTRACTION');
  }
  if (!Array.isArray(doesNotConfirm)) {
    errors.push('config: review confirmation_scope.does_not_confirm must be an array');
    return;
  }
  for (const item of ['SOURCE_PLAN', 'SOURCE_ACCESS', 'OPEN_QUESTIONS', 'PROPOSED_OPERATIONAL_RULES']) {
    if (!doesNotConfirm.includes(item)) {
      errors.push(`config: review confirmation_scope.does_not_confirm must include ${item}`);
    }
    if (Array.isArray(confirms) && confirms.includes(item)) {
      errors.push(`config: review confirmation_scope.confirms may not include ${item}`);
    }
  }
}

function checkSessionStatusConfig(sessionRetention, errors) {
  if (!isPlainObject(sessionRetention)) return;
  if (Object.prototype.hasOwnProperty.call(sessionRetention, 'status_enum')) {
    errors.push('config: a single session status_enum may not replace the four independent fields');
  }
  const status = sessionRetention.session_status;
  if (!isPlainObject(status)) {
    errors.push('config: session_retention.session_status is required');
    return;
  }
  if (status.schema_version !== SESSION_STATUS_SCHEMA_VERSION) {
    errors.push('config: session_status.schema_version is unexpected');
  }
  if (status.independent !== true) {
    errors.push('config: session_status.independent must be true');
  }
  if (status.no_field_may_imply_another !== true) {
    errors.push('config: session_status.no_field_may_imply_another must be true');
  }
  if (status.every_combination_valid !== true) {
    errors.push('config: session_status.every_combination_valid must be true');
  }
  if (!sameMembers(status.independent_fields, SESSION_STATUS_FIELD_NAMES)) {
    errors.push('config: session_status.independent_fields must name exactly the four fields');
  }

  const fields = status.fields;
  if (!isPlainObject(fields)) {
    errors.push('config: session_status.fields is required');
  } else {
    if (!sameMembers(Object.keys(fields), SESSION_STATUS_FIELD_NAMES)) {
      errors.push('config: session_status.fields must define exactly the four fields');
    }
    for (const field of SESSION_STATUS_FIELD_NAMES) {
      const definition = fields[field];
      if (!isPlainObject(definition)) {
        errors.push(`config: session_status.fields.${field} must be an object`);
        continue;
      }
      if (!sameMembers(definition.values, SESSION_STATUS_FIELDS[field])) {
        errors.push(`config: session_status.fields.${field}.values is unexpected`);
      }
      if (!nonEmpty(definition.meaning)) {
        errors.push(`config: session_status.fields.${field}.meaning is required`);
      }
    }
  }

  const examples = status.examples;
  if (!Array.isArray(examples) || examples.length < 2) {
    errors.push('config: session_status.examples must contain at least two combinations');
  } else {
    for (const [index, example] of examples.entries()) {
      for (const problem of validateSessionStatus(example)) {
        errors.push(`config: session_status.examples[${index}]: ${problem}`);
      }
    }
    const hasIncompleteDirectionalScorable = examples.some(example =>
      example.input_completeness === 'INCOMPLETE' &&
      example.decision_status === 'DIRECTIONAL_CALL' &&
      example.label_availability === 'SCORABLE'
    );
    const hasCompleteNoCallUnscorable = examples.some(example =>
      example.input_completeness === 'COMPLETE' &&
      example.decision_status === 'NO_CALL' &&
      example.label_availability === 'UNSCORABLE'
    );
    if (!hasIncompleteDirectionalScorable) {
      errors.push('config: session_status.examples must include incomplete inputs with a directional call and a scorable label');
    }
    if (!hasCompleteNoCallUnscorable) {
      errors.push('config: session_status.examples must include complete inputs with no call and an unscorable label');
    }
  }

  for (const combination of allSessionStatusCombinations()) {
    for (const problem of validateSessionStatus(combination)) {
      errors.push(`config: session_status combination is invalid: ${problem}`);
    }
  }
}

function checkFirstSlice(dir, firstSlice, errors) {
  if (!isPlainObject(firstSlice)) {
    errors.push('config: first_slice must be an object');
    return;
  }
  for (const key of ['id', 'status']) {
    if (!nonEmpty(firstSlice[key])) errors.push(`config: first_slice.${key} is required`);
  }
  for (const key of ['plan_file', 'acceptance_fixture']) {
    if (!nonEmpty(firstSlice[key])) {
      errors.push(`config: first_slice.${key} is required`);
    } else if (!fs.existsSync(path.join(dir, firstSlice[key]))) {
      errors.push(`config: first_slice.${key} does not exist`);
    }
  }
  if (firstSlice.passing_component_is_complete_dataset !== false) {
    errors.push('config: first_slice.passing_component_is_complete_dataset must be false');
  }
  for (const key of [
    'deployment_authorised', 'network_collection_authorised', 'bulk_collection_authorised',
    'supabase_write_authorised', 'historical_data_consumer_change_authorised'
  ]) {
    if (firstSlice[key] !== false) {
      errors.push(`config: first_slice.${key} must be false in the review increment`);
    }
  }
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
    for (const key of ['first_eligible_session', 'last_session']) {
      if (period[key] !== undefined && period[key] !== null) {
        if (!isIsoDate(period[key])) {
          errors.push(`config: period.${key} must be an ISO date`);
        } else if (isIsoDate(period.start) && isIsoDate(period.end) &&
            (period[key] < period.start || period[key] > period.end)) {
          errors.push(`config: period.${key} must sit inside the fixed range`);
        }
      }
    }
    for (const key of ['calendar_days', 'session_starts', 'min_sessions']) {
      if (period[key] !== undefined && period[key] !== null &&
          (!Number.isInteger(period[key]) || period[key] < 0)) {
        errors.push(`config: period.${key} must be a non-negative integer`);
      }
    }
    if (period.end_endpoint_local !== undefined && period.end_endpoint_local !== null &&
        !nonEmpty(period.end_endpoint_local)) {
      errors.push('config: period.end_endpoint_local must be a non-empty string');
    }
  }
  if (period.mode === 'AVAILABILITY_DRIVEN' && (period.start !== null || period.end !== null)) {
    errors.push('config: AVAILABILITY_DRIVEN must leave start and end null');
  }
  if (period.mode === 'REQUESTED_RANGE_PENDING_CONFIRMATION') {
    if (period.start !== null || period.end !== null) {
      errors.push('config: REQUESTED_RANGE_PENDING_CONFIRMATION must leave start and end null');
    }
    const requested = period.requested;
    if (!isPlainObject(requested)) {
      errors.push('config: REQUESTED_RANGE_PENDING_CONFIRMATION requires a requested period object');
    } else {
      for (const key of ['start', 'end']) {
        if (requested[key] !== null && !isIsoDate(requested[key])) {
          errors.push(`config: requested.${key} must be null or an ISO date`);
        }
      }
      if (isIsoDate(requested.start) && isIsoDate(requested.end) && requested.start > requested.end) {
        errors.push('config: requested.start is after requested.end');
      }
      if (requested.min_sessions !== null && requested.min_sessions !== undefined &&
          (!Number.isInteger(requested.min_sessions) || requested.min_sessions < 0)) {
        errors.push('config: requested.min_sessions must be null or a non-negative integer');
      }
    }
    const achieved = period.achieved_coverage;
    if (!isPlainObject(achieved)) {
      errors.push('config: REQUESTED_RANGE_PENDING_CONFIRMATION requires an achieved_coverage object');
    } else if (achieved.measured === true) {
      if (!isIsoDate(achieved.start) || !isIsoDate(achieved.end)) {
        errors.push('config: measured achieved_coverage requires ISO start and end');
      }
      if (!Number.isInteger(achieved.sessions) || achieved.sessions < 0) {
        errors.push('config: measured achieved_coverage requires a non-negative integer sessions');
      }
    }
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
  if (gate.status === 'ASTRA_CONFIRMED' && sources.status !== 'CONFIRMED') {
    for (const key of ['bulk_collection_authorised', 'source_plan_finalisation_authorised']) {
      if (gate[key] !== false) {
        errors.push(`config: gate.${key} must be false until sources are CONFIRMED`);
      }
    }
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
  checkReviewScope(config.review, errors);
  checkSessionStatusConfig(config.session_retention, errors);
  if (config.target && config.target.status === 'UNRESOLVED' && config.target.source !== null) {
    errors.push('config: an UNRESOLVED target must not carry a source');
  }
}

function checkReviewResolution(register, requirementIds, questionIds, ambiguityIds, errors) {
  const review = register.review_resolution;
  if (review === undefined) return;
  if (!isPlainObject(review)) {
    errors.push('register: review_resolution must be an object');
    return;
  }
  if (!REVIEW_OUTCOMES.has(review.outcome)) {
    errors.push(`register: unknown review_resolution.outcome ${review.outcome}`);
  }
  if (!isIsoDate(review.date)) {
    errors.push('register: review_resolution.date must be an ISO date');
  }
  const groups = [
    ['requirements', requirementIds],
    ['questions', questionIds],
    ['ambiguities', ambiguityIds]
  ];
  for (const [label, ids] of groups) {
    const entries = review[label];
    if (!isPlainObject(entries)) {
      errors.push(`register: review_resolution.${label} must be an object`);
      continue;
    }
    for (const id of ids) {
      const entry = entries[id];
      if (!isPlainObject(entry)) {
        errors.push(`register: review_resolution.${label} is missing ${id}`);
        continue;
      }
      if (!REVIEW_DISPOSITIONS.has(entry.disposition)) {
        errors.push(`register: review_resolution.${label}.${id} has unknown disposition ${entry.disposition}`);
      }
      if (!REVIEW_ATTRIBUTIONS.has(entry.attribution)) {
        errors.push(`register: review_resolution.${label}.${id} has unknown attribution ${entry.attribution}`);
      }
      if (!nonEmpty(entry.summary) || entry.summary.trim().length < 10) {
        errors.push(`register: review_resolution.${label}.${id} needs a summary`);
      }
    }
    for (const id of Object.keys(entries)) {
      if (!ids.has(id)) {
        errors.push(`register: review_resolution.${label} has unknown entry ${id}`);
      }
    }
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

  checkReviewResolution(register, requirementIds, questionIds, ambiguityIds, errors);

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
  if (config && config.first_slice) checkFirstSlice(dir, config.first_slice, errors);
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
      gate: config && config.gate ? config.gate.status : null,
      resolution: register.review_resolution ? {
        outcome: register.review_resolution.outcome,
        requirements: Object.keys(register.review_resolution.requirements || {}).length,
        questions: Object.keys(register.review_resolution.questions || {}).length,
        ambiguities: Object.keys(register.review_resolution.ambiguities || {}).length
      } : null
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
  REVIEW_DISPOSITIONS,
  REVIEW_ATTRIBUTIONS,
  checkConfig,
  checkRegister,
  checkAssignment,
  discoverAssignments
};
