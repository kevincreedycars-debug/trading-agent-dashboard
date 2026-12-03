'use strict';

// A session has four independent status fields. None of them is a synonym for another:
// a session may have incomplete inputs and still carry a directional call and a scorable label,
// or complete inputs and still carry no call and an unscorable label.
//
// This module is deliberately data-free. It validates the shape and the allowed values; it does not
// decide a call, label, verification class or completeness for a real session.

const SESSION_STATUS_SCHEMA_VERSION = 'data-gatherer-session-status-v1';

const SESSION_STATUS_FIELDS = Object.freeze({
  input_completeness: Object.freeze(['COMPLETE', 'INCOMPLETE']),
  input_verification: Object.freeze(['VERIFIED', 'PARTIALLY_VERIFIED', 'UNVERIFIED']),
  decision_status: Object.freeze(['DIRECTIONAL_CALL', 'NO_CALL']),
  label_availability: Object.freeze(['SCORABLE', 'UNSCORABLE', 'PENDING'])
});

const SESSION_STATUS_FIELD_NAMES = Object.freeze(Object.keys(SESSION_STATUS_FIELDS));
const OPTIONAL_KEYS = new Set(['reasons', 'notes']);

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function validateSessionStatus(status) {
  const errors = [];
  if (!isPlainObject(status)) {
    return ['session status must be an object'];
  }

  for (const field of SESSION_STATUS_FIELD_NAMES) {
    if (!Object.prototype.hasOwnProperty.call(status, field)) {
      errors.push(`session status is missing ${field}`);
      continue;
    }
    if (!SESSION_STATUS_FIELDS[field].includes(status[field])) {
      errors.push(
        `session status ${field} has unknown value ${JSON.stringify(status[field])}; ` +
        `allowed: ${SESSION_STATUS_FIELDS[field].join(', ')}`
      );
    }
  }

  for (const key of Object.keys(status)) {
    if (!SESSION_STATUS_FIELD_NAMES.includes(key) && !OPTIONAL_KEYS.has(key)) {
      errors.push(`session status has unknown field ${key}`);
    }
  }

  if (status.reasons !== undefined) {
    if (!isPlainObject(status.reasons)) {
      errors.push('session status reasons must be an object');
    } else {
      for (const [field, reasons] of Object.entries(status.reasons)) {
        if (!SESSION_STATUS_FIELD_NAMES.includes(field)) {
          errors.push(`session status reasons has unknown field ${field}`);
          continue;
        }
        if (!Array.isArray(reasons) || reasons.some(reason => typeof reason !== 'string' || !reason.trim())) {
          errors.push(`session status reasons.${field} must be an array of non-empty strings`);
        }
      }
    }
  }

  if (status.notes !== undefined && (typeof status.notes !== 'string' || !status.notes.trim())) {
    errors.push('session status notes must be a non-empty string when present');
  }

  return errors;
}

function createSessionStatus(input) {
  const status = {};
  for (const field of SESSION_STATUS_FIELD_NAMES) status[field] = input[field];
  if (input.reasons !== undefined) status.reasons = input.reasons;
  if (input.notes !== undefined) status.notes = input.notes;
  const errors = validateSessionStatus(status);
  if (errors.length) {
    throw new TypeError(errors.join('; '));
  }
  return Object.freeze(status);
}

function allSessionStatusCombinations() {
  const combinations = [];
  for (const input_completeness of SESSION_STATUS_FIELDS.input_completeness) {
    for (const input_verification of SESSION_STATUS_FIELDS.input_verification) {
      for (const decision_status of SESSION_STATUS_FIELDS.decision_status) {
        for (const label_availability of SESSION_STATUS_FIELDS.label_availability) {
          combinations.push({
            input_completeness,
            input_verification,
            decision_status,
            label_availability
          });
        }
      }
    }
  }
  return combinations;
}

module.exports = {
  SESSION_STATUS_SCHEMA_VERSION,
  SESSION_STATUS_FIELDS,
  SESSION_STATUS_FIELD_NAMES,
  allSessionStatusCombinations,
  createSessionStatus,
  validateSessionStatus
};
