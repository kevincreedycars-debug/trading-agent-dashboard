'use strict';

// The operation identity guard, proved on both entry points.
//
// The point of these tests is not that a function exists: it is that a wrong-model, wrong-version,
// wrong-period, partially stated or absent identity refuses *before* a provider is contacted and
// *before* a row can be written. Both the command line and the deployed n8n workflow are exercised,
// because a guard that lives only in the inventory builder is not a guard.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const identity = require('../lib/data_gatherer_identity');
const core = require('../lib/data_gatherer_identity_core');
const builder = require('../scripts/build_data_gatherer_dgs2_workflow');
const runner = require('../scripts/run_data_gatherer_dgs2_first_slice');

const FULL_WINDOW = { start: '2024-12-01', end: '2026-11-30' };
const FIRST_SLICE = { start: '2026-11-23', end: '2026-11-30' };

function resolvedIdentity(window) {
  const resolved = identity.resolveAssignment();
  return identity.operationIdentityOf(resolved, { window });
}

/** A fetch that counts every call and refuses to answer, so "zero requests" is measurable. */
function countingFetch() {
  const calls = [];
  const impl = async url => {
    calls.push(String(url));
    throw new Error(`unexpected provider request: ${String(url)}`);
  };
  return { impl, calls };
}

function refusalOf(error) {
  return error && error.name === 'IdentityRefusal' ? error.code : null;
}

// ---------------------------------------------------------------------------------------------
// One contract, not a second registry
// ---------------------------------------------------------------------------------------------

test('the identity contract is one pure module that both entry points share', () => {
  // The core is what the n8n bundle carries; it must not reach for node:fs or the network.
  const source = fs.readFileSync(path.join(__dirname, '../lib/data_gatherer_identity_core.js'), 'utf8');
  assert.equal(/require\(/.test(source), false, 'the bundled identity core must not require anything');
  assert.equal(/fetch\(/.test(source), false, 'the identity core must not call the network');

  // The resolver re-exports the same functions rather than re-implementing them.
  assert.equal(identity.assertOperationIdentity, core.assertOperationIdentity);
  assert.equal(identity.EXPECTED, core.EXPECTED);
  assert.equal(identity.operationIdentityOf(identity.resolveAssignment(), { window: FULL_WINDOW }).model, 'usd-layer1-challenger-v1');
});

test('the guard names the seven fields it requires and refuses when one is missing', () => {
  const complete = resolvedIdentity(FIRST_SLICE);
  identity.assertOperationIdentity(complete);
  for (const field of identity.IDENTITY_FIELDS) {
    const partial = { ...complete };
    delete partial[field];
    assert.throws(
      () => identity.assertOperationIdentity(partial),
      error => refusalOf(error) === 'MISSING_IDENTITY',
      `${field} is required`
    );
  }
});

// ---------------------------------------------------------------------------------------------
// The command line
// ---------------------------------------------------------------------------------------------

test('the command line refuses a wrong-model request before any provider request', async () => {
  const { impl, calls } = countingFetch();
  await assert.rejects(
    () =>
      runner.buildLiveSlice({
        window: FULL_WINDOW,
        fetchImpl: impl,
        sourceManifestId: 'manifest-test',
        apiKey: 'test-key',
        requested: { ...resolvedIdentity(FULL_WINDOW), model: 'usd_l1_25f_h1' }
      }),
    error => refusalOf(error) === 'WRONG_MODEL'
  );
  assert.equal(calls.length, 0, 'a wrong-model request must not reach FRED, ALFRED or Supabase');
});

test('the command line refuses an incomplete identity before any provider request', async () => {
  const { impl, calls } = countingFetch();
  await assert.rejects(
    () =>
      runner.buildLiveSlice({
        window: FULL_WINDOW,
        fetchImpl: impl,
        apiKey: 'test-key',
        requested: { model: 'usd-layer1-challenger-v1' }
      }),
    error => refusalOf(error) === 'MISSING_IDENTITY'
  );
  assert.equal(calls.length, 0);
});

test('the command line refuses a window outside the assignment period', async () => {
  const { impl, calls } = countingFetch();
  await assert.rejects(
    () => runner.buildLiveSlice({ window: { start: '2024-11-01', end: '2026-11-30' }, fetchImpl: impl, apiKey: 'test-key' }),
    error => refusalOf(error) === 'OUT_OF_PERIOD'
  );
  await assert.rejects(
    () => runner.buildLiveSlice({ window: { start: '2024-12-01', end: '2027-01-31' }, fetchImpl: impl, apiKey: 'test-key' }),
    error => refusalOf(error) === 'OUT_OF_PERIOD'
  );
  assert.equal(calls.length, 0);
});

test('the command line refuses a swapped requirement register or version', async () => {
  const { impl, calls } = countingFetch();
  await assert.rejects(
    () =>
      runner.buildLiveSlice({
        window: FULL_WINDOW,
        fetchImpl: impl,
        apiKey: 'test-key',
        requested: { ...resolvedIdentity(FULL_WINDOW), requirements_sha256: '0'.repeat(64) }
      }),
    error => refusalOf(error) === 'WRONG_REQUIREMENTS'
  );
  await assert.rejects(
    () =>
      runner.buildLiveSlice({
        window: FULL_WINDOW,
        fetchImpl: impl,
        apiKey: 'test-key',
        requested: { ...resolvedIdentity(FULL_WINDOW), assignment_version: 'v0.1.3' }
      }),
    error => refusalOf(error) === 'WRONG_VERSION'
  );
  assert.equal(calls.length, 0);
});

test('the write path refuses a payload whose identity is not this assignment', async () => {
  const { impl, calls } = countingFetch();
  await assert.rejects(
    () =>
      runner.persistSlice(
        { run: { run_key: 'x' }, observations: [], evidence: [], packages: [], checkpoints: [] },
        { fetchImpl: impl, operation: { identity: { ...resolvedIdentity(FULL_WINDOW), model: 'usd_l1_25f_h1' } } }
      ),
    error => refusalOf(error) === 'WRONG_MODEL'
  );
  assert.equal(calls.length, 0, 'a wrong identity must not reach the ingest RPC');
});


// ---------------------------------------------------------------------------------------------
// The deployed workflow
// ---------------------------------------------------------------------------------------------

function workflowOf(targetId) {
  const target = builder.TARGETS[targetId];
  return JSON.parse(fs.readFileSync(target.workflow_file, 'utf8'));
}

function planNodeCode(targetId) {
  const workflow = workflowOf(targetId);
  const node = workflow.nodes.find(candidate => candidate.name === 'Plan the bounded window');
  assert.ok(node, 'the workflow has no plan node');
  return { workflow, code: node.parameters.jsCode };
}

/** Runs the plan node's code the way n8n would: the bundle plus the glue, with an input item. */
function runPlan(targetId, incoming) {
  const { code } = planNodeCode(targetId);
  const item = { json: incoming === undefined ? {} : incoming };
  const input = { first: () => item, all: () => [item], last: () => item };
  const context = vm.createContext({
    $input: input,
    $: name => {
      throw new Error(`the plan node must not read another node: ${name}`);
    },
    $workflow: {},
    $execution: {}
  });
  // The node's code ends with a top-level `return [ ... ]`, which n8n wraps in a function; the same
  // wrapper keeps `return` legal here while the bundle still assigns its global inside the context.
  return vm.runInContext(`(function () {\n${code}\n})()`, context, { filename: `plan-${targetId}.js` });
}

test('the workflow embeds the identity the assignment files resolve to', () => {
  for (const targetId of ['first-slice', 'full-window']) {
    const expected = resolvedIdentity(builder.TARGETS[targetId].window);
    const { code } = planNodeCode(targetId);
    const embedded = /const IDENTITY = (\{[\s\S]*?\n\});/.exec(code);
    assert.ok(embedded, `${targetId}: the plan node must embed a literal identity`);
    assert.deepEqual(JSON.parse(embedded[1]), expected);
    const manifest = JSON.parse(fs.readFileSync(builder.TARGETS[targetId].manifest_file, 'utf8'));
    assert.deepEqual(manifest.identity, expected, `${targetId}: the manifest must record the same identity`);
  }
});

test('the plan node accepts an empty body and publishes the workflow identity', () => {
  const [item] = runPlan('first-slice', {});
  // The item comes from another vm realm, so the comparison is on the serialised identity.
  assert.equal(JSON.stringify(item.json.identity), JSON.stringify(resolvedIdentity(FIRST_SLICE)));
  assert.equal(item.json.identity_claims, null);
  assert.equal(item.json.sessions.length, 6);
});

test('the plan node refuses a wrong-model body before any HTTP node runs', () => {
  assert.throws(
    () => runPlan('full-window', { identity: { ...resolvedIdentity(FULL_WINDOW), model: 'usd_l1_25f_h1' } }),
    error => refusalOf(error) === 'WRONG_MODEL'
  );
  assert.throws(
    () => runPlan('full-window', { model: 'USD-L1-25F-H1-v0.1.0' }),
    error => refusalOf(error) === 'MISSING_IDENTITY',
    'a half-stated identity is refused rather than completed'
  );
  assert.throws(
    () =>
      runPlan('full-window', {
        identity: { ...resolvedIdentity(FULL_WINDOW), window: { start: '2024-12-01', end: '2026-12-31' } }
      }),
    error => refusalOf(error) === 'OUT_OF_PERIOD'
  );
});


test('the plan node reads a webhook envelope, so a caller cannot hide a conflicting claim in body', () => {
  // n8n's webhook trigger hands over { headers, query, body }; a claim sits at body.identity. Reading
  // only the top level would ignore it and run the collection anyway - the exact failure this gate
  // exists to prevent.
  assert.throws(
    () => runPlan('full-window', { headers: {}, query: {}, body: { identity: { model: 'usd_l1_25f_h1' } } }),
    error => refusalOf(error) === 'MISSING_IDENTITY'
  );
  assert.throws(
    () =>
      runPlan('full-window', {
        headers: {},
        query: {},
        body: { identity: { ...resolvedIdentity(FULL_WINDOW), model: 'usd_l1_25f_h1' } }
      }),
    error => refusalOf(error) === 'WRONG_MODEL'
  );
});

test('no HTTP node can be reached without passing the plan node', () => {
  for (const targetId of ['first-slice', 'full-window']) {
    const workflow = workflowOf(targetId);
    const triggers = workflow.nodes
      .filter(node => node.type === 'n8n-nodes-base.manualTrigger' || node.type === 'n8n-nodes-base.webhook')
      .map(node => node.name);
    const http = workflow.nodes.filter(node => node.type === 'n8n-nodes-base.httpRequest').map(node => node.name);
    assert.ok(http.length >= 5, 'the workflow is expected to make several provider requests');

    // Walk the graph from each trigger and record every node it can observe.
    const reachedFrom = trigger => {
      const seen = new Set();
      const queue = [trigger];
      while (queue.length) {
        const current = queue.shift();
        const targets = (workflow.connections[current] && workflow.connections[current].main) || [];
        for (const branch of targets) {
          for (const connection of branch || []) {
            if (!seen.has(connection.node)) {
              seen.add(connection.node);
              queue.push(connection.node);
            }
          }
        }
      }
      return seen;
    };

    for (const trigger of triggers) {
      const reached = reachedFrom(trigger);
      for (const node of http) {
        assert.ok(reached.has(node), `${targetId}: ${node} is reachable from ${trigger}`);
      }
      assert.ok(reached.has('Plan the bounded window'), `${targetId}: ${trigger} must enter the plan node`);
      // Every trigger's first hop is the plan node, so the guard runs before anything else.
      assert.equal(workflow.connections[trigger].main[0][0].node, 'Plan the bounded window');
    }
  }
});

test('the build node asserts the identity again before the only write', () => {
  for (const targetId of ['first-slice', 'full-window']) {
    const workflow = workflowOf(targetId);
    const build = workflow.nodes.find(node => node.name === 'Build and validate');
    const guardIndex = build.parameters.jsCode.indexOf('assertOperationIdentity(plan.identity)');
    const buildIndex = build.parameters.jsCode.indexOf('DataGathererDgs2Runtime.build(');
    assert.ok(guardIndex > 0, `${targetId}: the build node must re-check the identity`);
    assert.ok(guardIndex < buildIndex, `${targetId}: the check must come before the slice is built`);
    // The chain is build -> chunk -> persist -> receipt, so nothing writes between them.
    assert.equal(workflow.connections['Build and validate'].main[0][0].node, 'Chunk the payload');
    assert.equal(workflow.connections['Chunk the payload'].main[0][0].node, 'Persist slice');
    assert.equal(workflow.connections['Persist slice'].main[0][0].node, 'Slice receipt');
  }
});

test('the full-window workflow declares version 4, its evidence window and the 521-session period', () => {
  const workflow = workflowOf('full-window');
  const plan = workflow.nodes.find(node => node.name === 'Plan the bounded window').parameters.jsCode;
  assert.match(plan, /const PACKAGE_VERSION = 4;/);
  assert.match(plan, /const EVIDENCE_WINDOW_DAYS = 30;/);
  const manifest = JSON.parse(fs.readFileSync(builder.TARGETS['full-window'].manifest_file, 'utf8'));
  assert.equal(manifest.slice.package_version, 4);
  assert.equal(manifest.slice.window.start, FULL_WINDOW.start);
  assert.equal(manifest.slice.window.end, FULL_WINDOW.end);
  assert.equal(manifest.slice.sessions.length, 521);
});
