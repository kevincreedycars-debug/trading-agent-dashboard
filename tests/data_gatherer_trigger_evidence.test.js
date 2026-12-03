'use strict';

// Regression tests for the operator-side trigger's evidence reader. n8n answers a refused run with one
// line ("Error in workflow"); the node that refused, the status it refused with and the body it carried
// live in the execution record, and the evidence file is only checkable if they are read out of it.
// Two of the eight recorded attempts are the reason this exists: 7515 (an ALFRED 404 whose useful text
// is `404 - {"error_code":404,…}` inside `messages`) and 7533 (a Postgres refusal whose
// `PACKAGE_VERSION_CONFLICT …` text sits in the same place).

const test = require('node:test');
const assert = require('node:assert/strict');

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
