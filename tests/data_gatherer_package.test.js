'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { checkAssignment, discoverAssignments } = require('../lib/data_gatherer_package');

const root = path.resolve(__dirname, '..');

function committedAssignment() {
  const dirs = discoverAssignments(root);
  assert.ok(dirs.length > 0, 'at least one assignment package must exist');
  return dirs[0];
}

function copyAssignment() {
  const source = committedAssignment();
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'data-gatherer-'));
  const target = path.join(parent, path.basename(source));
  fs.cpSync(source, target, { recursive: true });
  return target;
}

function editJson(file, mutate) {
  const value = JSON.parse(fs.readFileSync(file, 'utf8'));
  mutate(value);
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
}

test('the committed assignment package validates', () => {
  const result = checkAssignment(committedAssignment());
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);
  assert.equal(result.summary.gate, 'AWAITING_ASTRA_REVIEW');
  assert.ok(result.summary.chains > 0);
  assert.ok(result.summary.requirements >= result.summary.chains);
});

test('a review-gated assignment cannot authorise bulk collection', () => {
  const dir = copyAssignment();
  editJson(path.join(dir, 'assignment.config.json'), config => {
    config.gate.bulk_collection_authorised = true;
  });
  const result = checkAssignment(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('bulk_collection_authorised')));
});

test('an unresolved requirement may not carry a value', () => {
  const dir = copyAssignment();
  editJson(path.join(dir, 'requirements.register.json'), register => {
    const target = register.requirements.find(item => item.status === 'UNRESOLVED');
    assert.ok(target, 'fixture needs an UNRESOLVED requirement');
    target.value = 42;
  });
  const result = checkAssignment(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('UNRESOLVED but carries a value')));
});

test('every chain must have a requirement', () => {
  const dir = copyAssignment();
  editJson(path.join(dir, 'requirements.register.json'), register => {
    const chainId = register.chains[0].id;
    register.requirements = register.requirements.filter(
      item => !(item.chains || []).includes(chainId)
    );
  });
  const result = checkAssignment(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('has no requirement')));
});

test('a fixed range period must carry both dates', () => {
  const dir = copyAssignment();
  editJson(path.join(dir, 'assignment.config.json'), config => {
    config.period.mode = 'FIXED_RANGE';
    config.period.start = null;
    config.period.end = null;
  });
  const result = checkAssignment(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('FIXED_RANGE requires ISO start and end')));
});
