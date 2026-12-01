'use strict';

// The n8n Code node sandbox has no node:crypto, so the generated workflow bundle hashes through
// lib/data_gatherer_first_slice/sha256.js instead. If that portable hash ever disagreed with the
// native one, the same ALFRED responses would produce a different run key inside n8n than on the
// CLI, and a replay would look like a new run. This pins byte equality.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const portable = require('../lib/data_gatherer_first_slice/sha256');

function native(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

test('the portable hash matches node:crypto across padding and encoding boundaries', () => {
  const cases = [
    '',
    'a',
    'abc',
    'a'.repeat(55),
    'a'.repeat(56),
    'a'.repeat(63),
    'a'.repeat(64),
    'a'.repeat(65),
    'a'.repeat(1000),
    'a'.repeat(100000),
    'é',
    'ß',
    '日本語',
    '𠜎',
    'x😀y',
    JSON.stringify({ observations: [{ date: '2026-11-20', value: '4.63' }], vintage: ['2026-11-23'] })
  ];
  for (const value of cases) {
    assert.equal(portable.sha256Hex(value), native(value), `mismatch for a ${value.length} character input`);
  }
});

test('the portable createHash surface hashes the concatenation the slice asks for', () => {
  const streamed = portable.createHash('sha256');
  streamed.update('{"initial":');
  streamed.update('[]');
  streamed.update(',"matrix":[]}');
  assert.equal(streamed.digest('hex'), native('{"initial":[],"matrix":[]}'));
  assert.equal(portable.createHash('SHA256').update('abc').digest(), native('abc'));
});

test('the portable hash refuses an algorithm or an encoding it does not implement', () => {
  assert.throws(() => portable.createHash('md5'), /only implements sha256/);
  assert.throws(() => portable.createHash('sha256').update('abc').digest('base64'), /only digests to hex/);
});

test('utf8Bytes encodes astral characters as four bytes rather than two surrogates', () => {
  assert.deepEqual(Array.from(portable.utf8Bytes('a')), [0x61]);
  assert.deepEqual(Array.from(portable.utf8Bytes('é')), [0xc3, 0xa9]);
  assert.deepEqual(Array.from(portable.utf8Bytes('日')), [0xe6, 0x97, 0xa5]);
  assert.deepEqual(Array.from(portable.utf8Bytes('😀')), [0xf0, 0x9f, 0x98, 0x80]);
});
