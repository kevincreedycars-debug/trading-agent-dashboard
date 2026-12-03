'use strict';

// Regression tests for the operator-side trigger's evidence reader. n8n answers a refused run with one
// line ("Error in workflow"); the node that refused, the status it refused with and the body it carried
// live in the execution record, and the evidence file is only checkable if they are read out of it.
// Two of the eight recorded attempts are the reason this exists: 7515 (an ALFRED 404 whose useful text
// is `404 - {"error_code":404,…}` inside `messages`) and 7533 (a Postgres refusal whose
// `PACKAGE_VERSION_CONFLICT …` text sits in the same place).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const trigger = require('../scripts/trigger_data_gatherer_dgs2_first_slice');

function execution(runData, lastNodeExecuted) {
  return { data: { resultData: { runData, lastNodeExecuted } } };
}

const fetchStub = payload => async () => payload;

const HTTP_CONFLICT = {
  name: 'NodeApiError',
  description: 'PACKAGE_VERSION_CONFLICT natural_key=usd-l1-london-pit-conditional|v0.1.2|2026-11-23|us_2y_yield package_id=us_2y_yield-3f8b0a21aeea275c; rebuild with a higher version',
  messages: ['400 - {"code":"P0001","details":null,"hint":null,"message":"PACKAGE_VERSION_CONFLICT natural_key=usd-l1-london-pit-conditional|v0.1.2|2026-11-23|us_2y_yield package_id=us_2y_yield-3f8b0a21aeea275c; rebuild with a higher version"}'],
  httpCode: '400',
  message: 'Bad request - please check your parameters'
};

const HTTP_NOT_FOUND = {
  name: 'NodeApiError',
  description: 'Not Found',
  messages: ['404 - {"error_code":404,"error_message":"Not Found"}'],
  httpCode: '404',
  message: 'The resource you are requesting could not be found'
};

test('an HTTP refusal keeps the body n8n wrapped, not only n8n\'s own wording', () => {
  assert.match(trigger.refusalText(HTTP_CONFLICT), /^PACKAGE_VERSION_CONFLICT natural_key=.*rebuild with a higher version$/);
  assert.equal(trigger.refusalText(HTTP_NOT_FOUND), 'Not Found');
  assert.equal(trigger.refusalText({ name: 'ReferenceError', message: 'URL is not defined [line 2034]' }), null,
    'a code-node error has no messages array and no JSON body to unwrap');
});

test('a refused execution is recorded with its node, status and body', async () => {
  const failing = await trigger.failureOf('https://n8n.invalid', 'key', '7533', fetchStub(execution({
    'Build and validate': [{ data: { main: [[{ json: { package_version: 2 } }]] } }],
    'Persist slice': [{ data: {}, error: HTTP_CONFLICT }]
  }, 'Persist slice')));
  assert.equal(failing.execution_id, '7533');
  assert.equal(failing.node, 'Persist slice');
  assert.equal(failing.error_name, 'NodeApiError');
  assert.equal(failing.http_code, '400');
  assert.match(failing.error_message, /^PACKAGE_VERSION_CONFLICT /);
  assert.equal(failing.response, HTTP_CONFLICT.messages[0], 'the raw line is kept beside the unwrapped one');
});

test('a code-node refusal is recorded from its own message', async () => {
  const failing = await trigger.failureOf('https://n8n.invalid', 'key', '7532', fetchStub(execution({
    'Build and validate': [{ data: {}, error: { name: 'ReferenceError', message: 'URL is not defined [line 2034]' } }]
  })));
  assert.equal(failing.node, 'Build and validate');
  assert.equal(failing.error_message, 'URL is not defined [line 2034]');
  assert.equal(failing.http_code, null);
  assert.equal(failing.response, null);
});

test('an execution with no error object still names the node it stopped on', async () => {
  const failing = await trigger.failureOf('https://n8n.invalid', 'key', '7539', fetchStub(execution({
    'Plan the bounded window': [{ data: {} }]
  }, 'Plan the bounded window')));
  assert.equal(failing.node, 'Plan the bounded window');
  assert.equal(failing.error_message, null, 'no reason is invented when the record carries none');
});

test('an unreadable execution is noted, not thrown', async () => {
  const failing = await trigger.failureOf('https://n8n.invalid', 'key', '7540', async () => {
    throw new Error('GET executions/7540 -> 404');
  });
  assert.equal(failing.execution_id, '7540');
  assert.match(failing.read_error, /404/);
  assert.equal(failing.node, undefined);
});

test('no execution id yields no failure block', async () => {
  assert.equal(await trigger.failureOf('https://n8n.invalid', 'key', null, fetchStub(execution({}))), null);
});

// The evidence file is committed, and this repository is published. A session is recorded as the
// decision it carries - dates, the four independent status fields and the package identity - while the
// numeric source value stays in the database, because the public raw redistribution lane is not settled.
test('a receipt is recorded as counts and decisions, not as source values', () => {
  const summary = trigger.receiptSummary({
    ok: true,
    run_id: 'e185b357-ec4c-43de-8ffb-f1ff3dc0758b',
    package_version: 3,
    sessions: [{
      session_date: '2026-11-23',
      cutoff_at_utc: '2026-11-23T05:00:00.000Z',
      source_status: 'PUBLISHED_CURRENT',
      source_observation_date: '2026-11-20',
      source_value: 4.63,
      source_release_at_utc: '2026-11-23T05:00:00.000Z',
      staleness_business_days: 1,
      input_completeness: 'COMPLETE',
      input_verification: 'PARTIALLY_VERIFIED',
      decision_status: 'NO_CALL',
      label_availability: 'PENDING',
      package_version: 3,
      package_id: 'us_2y_yield-96a35cb2374be8e5',
      content_sha256: '96a35cb2374be8e5d0bfa6e4e03a6a12b627df551d1cd9a32d6d6b6f27369b46'
    }],
    storage: { packages_inserted: 6 }
  });
  const session = summary.sessions[0];
  assert.equal(Object.prototype.hasOwnProperty.call(session, 'source_value'), false,
    'the numeric value never enters the evidence file');
  assert.equal(session.value_present, true);
  assert.equal(session.session_date, '2026-11-23');
  assert.equal(session.source_status, 'PUBLISHED_CURRENT');
  assert.equal(session.input_completeness, 'COMPLETE');
  assert.equal(session.input_verification, 'PARTIALLY_VERIFIED');
  assert.equal(session.decision_status, 'NO_CALL');
  assert.equal(session.label_availability, 'PENDING');
  assert.equal(session.package_id, 'us_2y_yield-96a35cb2374be8e5');
  assert.equal(session.content_sha256, '96a35cb2374be8e5d0bfa6e4e03a6a12b627df551d1cd9a32d6d6b6f27369b46');
  assert.equal(summary.storage.packages_inserted, 6);
  assert.equal(trigger.sessionSummary({ session_date: '2026-11-26', source_value: null }).value_present, false,
    'a null source row is recorded as absent, not as zero');
  assert.equal(trigger.receiptSummary({ sessions: null }).sessions, null);
});

test('the committed evidence is the eight attempts and publishes no source value', () => {
  const text = fs.readFileSync(trigger.EVIDENCE_FILE, 'utf8');
  const evidence = JSON.parse(text);
  const hasKey = (value, key) => {
    if (Array.isArray(value)) return value.some(entry => hasKey(entry, key));
    if (!value || typeof value !== 'object') return false;
    return Object.keys(value).some(name => name === key || hasKey(value[name], key));
  };
  assert.equal(hasKey(evidence.attempts, 'source_value'), false,
    'the numeric value stays in the database; a committed file may only carry its presence');
  assert.equal(/"source_value":\s*-?\d/.test(text), false, 'no number follows the key anywhere in the file');
  assert.equal(evidence.schema_version, trigger.SCHEMA_VERSION);
  assert.equal(evidence.attempts.length, 8);
  assert.equal(evidence.attempts.every(attempt => attempt.workflow_active_at_request === true), true);
  const byId = id => evidence.attempts.find(attempt => attempt.execution_id === id);
  assert.equal(byId('7536').receipt.storage.packages_inserted, 6);
  assert.equal(byId('7536').receipt.storage.packages_skipped, 0);
  assert.equal(byId('7537').receipt.storage.packages_inserted, 0);
  assert.equal(byId('7537').receipt.storage.packages_skipped, 6);
  assert.equal(byId('7537').receipt.run_id, byId('7536').receipt.run_id, 'the replay is the same run');
  assert.equal(byId('7536').receipt.sessions.length, 6);
  assert.equal(byId('7536').receipt.sessions.every(session => session.value_present === true), true);
  for (const attempt of evidence.attempts.filter(entry => !entry.ok)) {
    assert.ok(attempt.failure && attempt.failure.node, `refusal ${attempt.execution_id} names the node it stopped in`);
  }
  assert.equal(evidence.redactions.length, 1);
  assert.equal(evidence.redactions[0].replaced_with, 'value_present');
});
