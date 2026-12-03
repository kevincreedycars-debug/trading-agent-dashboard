'use strict';

// A source contract for the official ICE U.S. Dollar Index cash series. This is deliberately
// stricter than an adapter: it refuses every proxy before an adapter can read it.

const REQUIRED_FIELDS = [
  'publisher',
  'instrument_kind',
  'official_cash_dxy',
  'index_name',
  'methodology_version',
  'stamp_convention',
  'licence_or_entitlement',
  'history_available'
];

function nonEmpty(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isIceDataIndices(publisher) {
  return /^ice data indices(,? llc)?$/i.test(String(publisher || '').trim());
}

function validateOfficialDxySource(source) {
  const errors = [];
  for (const field of REQUIRED_FIELDS) {
    if (source[field] === undefined || source[field] === null) {
      errors.push(`DXY source is missing ${field}`);
    }
  }
  if (!isIceDataIndices(source.publisher)) {
    errors.push('DXY publisher must be ICE Data Indices, LLC');
  }
  if (source.instrument_kind !== 'cash_index') {
    errors.push('DXY instrument_kind must be cash_index');
  }
  if (source.official_cash_dxy !== true) {
    errors.push('DXY official_cash_dxy must be true');
  }
  if (!/\b(U\.?S\.? dollar index|us dollar index|dxy)\b/i.test(String(source.index_name || ''))) {
    errors.push('DXY index_name must name the U.S. Dollar Index');
  }
  if (!nonEmpty(source.methodology_version)) {
    errors.push('DXY methodology_version is required');
  }
  if (!nonEmpty(source.stamp_convention)) {
    errors.push('DXY stamp_convention is required');
  }
  if (!nonEmpty(source.licence_or_entitlement)) {
    errors.push('DXY licence_or_entitlement is required');
  }
  if (source.history_available !== true) {
    errors.push('DXY history_available must be true');
  }
  return errors;
}

function assertOfficialDxySource(source) {
  const errors = validateOfficialDxySource(source || {});
  if (errors.length) throw new Error(errors.join('; '));
  return true;
}

module.exports = {
  REQUIRED_FIELDS,
  assertOfficialDxySource,
  isIceDataIndices,
  validateOfficialDxySource
};
