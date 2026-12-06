'use strict';

// The generated n8n workflow is only trustworthy if it runs the same code as the CLI. These tests
// check the file is current, that the workflow is only ever operator- or caller-started (one manual
// trigger and one authenticated on-demand webhook, never a schedule), and that the bundle embedded in
// its Code nodes reproduces the library's payload and run key from the recorded ALFRED capture.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const vm = require('node:vm');

const slice = require('../lib/data_gatherer_first_slice/dgs2_slice');
const sliceBuild = require('../lib/data_gatherer_first_slice/slice_build');
const fred = require('../lib/data_gatherer_adapters/fred');
const builder = require('../scripts/build_data_gatherer_dgs2_workflow');
const runner = require('../scripts/run_data_gatherer_dgs2_first_slice');

const root = path.resolve(__dirname, '..');
const workflowText = fs.readFileSync(builder.WORKFLOW_FILE, 'utf8');
const workflow = JSON.parse(workflowText);
const capture = JSON.parse(
  fs.readFileSync(path.join(root, 'tests/fixtures/alfred/dgs2-first-slice-alfred-capture.json'), 'utf8')
);
const manifest = JSON.parse(fs.readFileSync(builder.MANIFEST_FILE, 'utf8'));
const bundle = builder.buildBundle();

const CHAIN = [
  'When clicking Execute workflow',
  'Plan the bounded window',
  'ALFRED vintage dates',
  'Bind the vintage window',
  'ALFRED initial releases',
  'ALFRED vintage matrix',
  'Resolve source manifest',
  'Build and validate',
  'Chunk the payload',
  'Persist slice',
  'Slice receipt'
];

// The bundle only has to be evaluated in memory; it is the same text a Code node receives.
function loadRuntime() {
  const sandbox = {};
  new Function('globalThis', bundle)(sandbox);
  const runtime = sandbox.DataGathererDgs2Runtime;
  assert.ok(runtime, 'the bundle did not expose DataGathererDgs2Runtime');
  return runtime;
}

// The first real webhook execution died with "DataGathererDgs2Runtime is not defined": the Code node
// sandbox defines `module`, so the bundle's wrapper took the CommonJS branch, returned, and never
// assigned the global the appended glue reads. loadRuntime above cannot catch that, because
// `new Function` has no `module` in scope. This test puts one there.
test('the bundle exposes its runtime as a global even where a CommonJS module is in scope', () => {
  const sandbox = {};
  const moduleShim = { exports: {} };
  new Function('globalThis', 'module', 'require', bundle)(
    sandbox,
    moduleShim,
    request => {
      throw new Error(`the workflow bundle must not require ${request}`);
    }
  );
  assert.ok(sandbox.DataGathererDgs2Runtime, 'module was in scope, so the global has to be assigned too');
  assert.equal(sandbox.DataGathererDgs2Runtime, moduleShim.exports);
  assert.equal(typeof sandbox.DataGathererDgs2Runtime.sessions, 'function');
  assert.match(String(sandbox.DataGathererDgs2Runtime.BUNDLE_SHA256), /^[a-f0-9]{64}$/);
});

function nodeNamed(name) {
  const node = workflow.nodes.find(candidate => candidate.name === name);
  assert.ok(node, `the workflow has no node named ${name}`);
  return node;
}

// Replays the captured ALFRED responses, so the CLI runner can run without a network call.
function replayFetch() {
  return async url => {
    const parsed = new URL(String(url));
    let body;
    if (parsed.pathname.endsWith('/vintagedates')) {
      body = { count: capture.vintage_dates.length, vintage_dates: capture.vintage_dates };
    } else if (parsed.searchParams.get('output_type') === '4') {
      body = capture.initial_release.body;
    } else {
      body = capture.vintage_matrix.body;
    }
    return { ok: true, status: 200, text: async () => JSON.stringify(body) };
  };
}

// The inputs both paths receive: the captured bodies normalised the way the workflow normalises them.
function sharedInputs(runtime) {
  const definition = builder.sliceDefinition();
  const sessions = runtime.sessions(definition, builder.WINDOW);
  const queries = runtime.queries(builder.WINDOW);
  const bound = runtime.bindVintageEnd({ window: builder.WINDOW, vintageDates: capture.vintage_dates, queries });
  const responses = runtime.normalize({
    seriesId: definition.component.series_key,
    initialRelease: capture.initial_release.body,
    vintageMatrix: capture.vintage_matrix.body,
    initialReleaseRequest: capture.initial_release.request,
    vintageMatrixRequest: capture.vintage_matrix.request
  });
  return {
    definition,
    sessions,
    bound,
    input: {
      definition,
      sessions,
      window: builder.WINDOW,
      initialRelease: responses.initialRelease,
      vintageMatrix: responses.vintageMatrix,
      retrieval: {
        status: 'OK',
        retrieved_at_utc: capture.initial_release.request.retrieved_at_utc,
        request_id: `alfred:dgs2:${builder.WINDOW.start}..${builder.WINDOW.end}`
      },
      sourceManifestId: 'manifest-dgs2-capture',
      generatedAtUtc: '2026-12-01T00:00:00Z',
      requestCount: 4,
      // What the plan node hands the build node: the version this run writes.
      packageVersion: builder.PACKAGE_VERSION
    }
  };
}


test('the generated workflow matches its builder', () => {
  const output = execFileSync(
    process.execPath,
    [path.join(root, 'scripts/build_data_gatherer_dgs2_workflow.js'), '--check'],
    { encoding: 'utf8' }
  );
  assert.match(output, /"ok": true/);
  assert.equal(manifest.workflow.file, path.relative(root, builder.WORKFLOW_FILE).replace(/\\/g, '/'));
  assert.equal(manifest.workflow.name, builder.WORKFLOW_NAME);
  assert.equal(manifest.workflow.active, true);
  assert.equal(manifest.workflow.trigger, 'manual+webhook');
  assert.deepEqual(manifest.workflow.triggers, ['manual', 'webhook']);
  // The deployment is active and on demand. The status vocabulary gained a third state for exactly this:
  // an authenticated webhook that exists and answers, with nothing firing it on a schedule.
  assert.equal(manifest.workflow.deployment_status, 'ACTIVE_ON_DEMAND');
  assert.equal(manifest.deployment.verified.schedule_nodes, 0);
  assert.equal(manifest.deployment.verified.webhook_authentication, 'headerAuth');
  assert.equal(manifest.deployment.name_says_disabled, true);
  assert.match(manifest.deployment.verified.method, /GET \/api\/v1\/workflows/);
});

test('the workflow file is inactive, operator-triggered and free of self-starting nodes', () => {
  assert.equal(workflow.active, false);
  assert.equal(workflow.settings.executionTimeout, 300);
  const types = [...new Set(workflow.nodes.map(node => node.type))].sort();
  assert.deepEqual(types, [
    'n8n-nodes-base.code',
    'n8n-nodes-base.httpRequest',
    'n8n-nodes-base.manualTrigger',
    'n8n-nodes-base.stickyNote',
    'n8n-nodes-base.webhook'
  ]);
  const triggers = workflow.nodes.filter(node => /trigger|webhook|schedule|cron|poll/i.test(node.type));
  assert.deepEqual(triggers.map(node => node.type).sort(), [
    'n8n-nodes-base.manualTrigger',
    'n8n-nodes-base.webhook'
  ]);
  // Nothing may run a command, wake itself on a schedule or poll: the only entries are an operator
  // click and one on-demand webhook that an owner has to activate.
  assert.equal(
    workflow.nodes.some(node => /executeCommand|schedule|cron|interval|poll/i.test(node.type)),
    false
  );
  assert.equal(workflow.nodes.filter(node => node.type === 'n8n-nodes-base.webhook').length, 1);
  assert.equal(workflow.nodes.filter(node => node.type === 'n8n-nodes-base.code').length, 5);
  const names = workflow.nodes.map(node => node.name);
  assert.equal(new Set(names).size, names.length, 'node names must be unique');
  assert.equal(workflow.nodes.filter(node => node.type === 'n8n-nodes-base.stickyNote').length, 2);
});

test('the on-demand webhook is authenticated, header-only and cannot answer while inactive', () => {
  const webhook = nodeNamed(builder.WEBHOOK_NODE_NAME);
  assert.equal(webhook.type, 'n8n-nodes-base.webhook');
  assert.equal(webhook.parameters.httpMethod, 'POST');
  assert.equal(webhook.parameters.path, builder.WEBHOOK_PATH);
  assert.equal(webhook.parameters.authentication, 'headerAuth');
  assert.equal(webhook.parameters.responseMode, 'lastNode');
  // The id names a credential; the header value is never in the repository.
  assert.equal(webhook.credentials.httpHeaderAuth.id, manifest.webhook.credential_id);
  assert.equal(webhook.credentials.httpHeaderAuth.name, builder.WEBHOOK_CREDENTIAL_NAME);
  assert.deepEqual(Object.keys(webhook.credentials.httpHeaderAuth).sort(), ['id', 'name']);
  assert.equal(webhook.parameters.sendHeaders, undefined);
  assert.equal(webhook.parameters.headerParameters, undefined);

  assert.equal(manifest.webhook.node, builder.WEBHOOK_NODE_NAME);
  assert.equal(manifest.webhook.path, builder.WEBHOOK_PATH);
  assert.equal(manifest.webhook.url_path, `/webhook/${builder.WEBHOOK_PATH}`);
  assert.equal(manifest.webhook.method, 'POST');
  assert.equal(manifest.webhook.authentication, 'headerAuth');
  assert.equal(manifest.webhook.header_secret_stored_as, 'DGS2_WEBHOOK_TOKEN');
  assert.equal(manifest.webhook.activation_required, true);
  assert.equal(manifest.webhook.schedule, null);
  assert.equal(manifest.credentials.webhook, manifest.webhook.credential_id);

  // Both triggers reach the same plan node, so a caller and an operator run identical code.
  assert.deepEqual(workflow.connections[builder.WEBHOOK_NODE_NAME], {
    main: [[{ node: 'Plan the bounded window', type: 'main', index: 0 }]]
  });
  // A webhook with no credential id would be an unauthenticated write route, so the build refuses.
  assert.throws(() => builder.workflow({ definition: builder.sliceDefinition(), bundle, credentials: {} }),
    /needs the DGS2 header-auth credential id/);
});

test('the node chain is the documented operator run', () => {
  for (let index = 0; index < CHAIN.length - 1; index += 1) {
    assert.deepEqual(workflow.connections[CHAIN[index]], {
      main: [[{ node: CHAIN[index + 1], type: 'main', index: 0 }]]
    });
  }
  assert.equal(workflow.connections['Slice receipt'], undefined);
  assert.equal(nodeNamed('Persist slice').parameters.method, 'POST');
  assert.match(nodeNamed('Persist slice').parameters.url, /\/rpc\/data_gatherer_ingest_slice$/);
  assert.equal(nodeNamed('Resolve source manifest').parameters.method, 'GET');
  assert.match(nodeNamed('ALFRED vintage matrix').parameters.url, /vintage_matrix_path/);
});

test('the ALFRED requests are credential-scoped and never embed the key', () => {
  for (const name of ['ALFRED vintage dates', 'ALFRED initial releases', 'ALFRED vintage matrix']) {
    const node = nodeNamed(name);
    // The leading `=` marks the URL as a parameter expression; without it n8n sends the braces
    // literally and ALFRED answers 404.
    assert.match(node.parameters.url, /^=https:\/\/api\.stlouisfed\.org\/fred\//);
    assert.equal(node.parameters.method, 'GET');
    assert.equal(node.parameters.sendQuery, true);
    assert.equal(node.parameters.specifyQuery, 'json');
    if (manifest.credentials.fred) {
      assert.equal(node.parameters.authentication, 'genericCredentialType');
      assert.equal(node.parameters.genericAuthType, 'httpQueryAuth');
      assert.equal(node.credentials.httpQueryAuth.id, manifest.credentials.fred);
    }
  }
  // A FRED key is 32 hex characters; none may appear in the committed workflow.
  assert.equal(/api_key=[0-9a-f]{16,}/i.test(workflowText), false);
  assert.equal(/\b[0-9a-f]{32}\b/.test(workflowText), false);
  for (const node of workflow.nodes.filter(candidate => candidate.credentials)) {
    for (const value of Object.values(node.credentials)) {
      assert.deepEqual(Object.keys(value).sort(), ['id', 'name']);
    }
  }
});

test('every node parameter that carries an expression is marked as one', () => {
  // n8n resolves an embedded {{ }} in a parameter only when the value starts with `=`. The first
  // real webhook execution proved the cost of forgetting it: the URL went out with the braces in
  // it, ALFRED answered 404 and the run stopped before the first read.
  const offenders = [];
  const walk = (nodeName, location, value) => {
    if (typeof value === 'string') {
      if (value.includes('{{') && !value.startsWith('=')) offenders.push(`${nodeName}.${location}`);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((entry, index) => walk(nodeName, `${location}[${index}]`, entry));
      return;
    }
    if (value && typeof value === 'object') {
      for (const [key, entry] of Object.entries(value)) walk(nodeName, `${location}.${key}`, entry);
    }
  };
  for (const node of workflow.nodes) {
    if (node.type === 'n8n-nodes-base.stickyNote') continue;
    walk(node.name, 'parameters', node.parameters);
  }
  assert.deepEqual(offenders, [], `these parameters would be sent literally: ${offenders.join(', ')}`);
});

test('the bundle prints the request uri without the URL class the sandbox lacks', () => {
  // A fresh vm context carries the language intrinsics and nothing else, which is what the Code
  // node sandbox looks like: no URL class. The "Build and validate" node died there with
  // "URL is not defined" until the bundle grew its shim, and a shim is only acceptable if it prints
  // the byte-identical uri the adapter prints on node.
  const context = vm.createContext({});
  vm.runInContext(bundle, context);
  assert.equal(typeof context.URL, 'undefined', 'the sandbox this test models must not have URL');
  const runtime = context.DataGathererDgs2Runtime;
  assert.ok(runtime, 'the bundle did not expose its runtime inside the sandbox');
  const query = {
    series_id: 'DGS2',
    observation_start: '2026-11-16',
    observation_end: '2026-11-30',
    realtime_start: '2026-11-23',
    realtime_end: '2026-11-30',
    output_type: 4,
    file_type: 'json'
  };
  const native = fred.sanitizeUrl(fred.buildUrl('series/observations', query, 'REDACTED_KEY').toString());
  const shimmed = runtime.describeUrl('series/observations', query);
  assert.equal(shimmed, native);
  assert.match(shimmed, /api_key=%5BREDACTED%5D/);
  // The matrix and the initial-release reads carry the same shape, so one parity check covers both.
  assert.equal(runtime.describeUrl('series/vintagedates', { series_id: 'DGS2', sort_order: 'desc', limit: 1, file_type: 'json' }),
    fred.sanitizeUrl(fred.buildUrl('series/vintagedates', { series_id: 'DGS2', sort_order: 'desc', limit: 1, file_type: 'json' }, 'REDACTED_KEY').toString()));
});

test('every Code node carries the bundle and the bundle hash is honest', () => {
  assert.equal(
    crypto.createHash('sha256').update(JSON.stringify(builder.ALL_SOURCE_FILES)).digest('hex'),
    builder.BUNDLE_SHA256
  );
  const codeNodes = workflow.nodes.filter(node => node.type === 'n8n-nodes-base.code');
  const carrying = codeNodes.filter(node => node.parameters.jsCode.startsWith(bundle));
  assert.deepEqual(carrying.map(node => node.name), [
    'Plan the bounded window',
    'Bind the vintage window',
    'Build and validate'
  ]);
  for (const node of carrying) {
    assert.ok(node.parameters.jsCode.includes(builder.BUNDLE_SHA256), `${node.name} does not carry the bundle hash`);
    assert.ok(node.parameters.jsCode.includes(builder.BUNDLE_VERSION), `${node.name} does not carry the bundle version`);
  }
  // The receipt only reads the RPC answer, so it must not carry 100 kB of builder.
  assert.equal(nodeNamed('Slice receipt').parameters.jsCode.includes(builder.BUNDLE_SHA256), false);
  for (const entry of builder.ALL_SOURCE_FILES) {
    assert.ok(fs.existsSync(path.join(root, entry.path)), `${entry.path} is listed but missing`);
  }
});

test('the bundled runtime computes the library slice from the captured ALFRED bodies', () => {
  const runtime = loadRuntime();
  assert.equal(runtime.BUNDLE_VERSION, builder.BUNDLE_VERSION);
  assert.equal(runtime.BUNDLE_SHA256, builder.BUNDLE_SHA256);
  assert.deepEqual(runtime.SOURCE_FILES, builder.ALL_SOURCE_FILES);

  const { definition, sessions, bound, input } = sharedInputs(runtime);
  assert.deepEqual(sessions, slice.sliceSessions(definition, builder.WINDOW));
  assert.deepEqual(runtime.queries(builder.WINDOW), sliceBuild.alfredRequestQueries({ window: builder.WINDOW }));
  assert.equal(bound.realtimeEnd, capture.realtime_end);
  assert.equal(bound.queries.initial_release.query.realtime_end, capture.realtime_end);
  assert.equal(bound.queries.vintage_matrix.query.realtime_end, capture.realtime_end);

  const viaRuntime = runtime.build(input);
  const viaLibrary = sliceBuild.buildSliceArtifacts({ ...input, workflow: {} });
  assert.equal(viaRuntime.verdict.ok, true, JSON.stringify(viaRuntime.verdict.errors));
  assert.deepEqual(viaRuntime.payload, viaLibrary.payload);
  assert.equal(viaRuntime.run_key, viaLibrary.run.run_key);
  assert.equal(viaRuntime.payload_sha256, viaLibrary.payloadSha256);
  assert.equal(viaRuntime.realtime_end, capture.realtime_end);
  assert.equal(viaRuntime.payload.observations.length, 6);
  assert.equal(viaRuntime.payload.packages.length, 6);
});

test('the deployed workflow writes package version 3 and bounds it on the session input cutoff', () => {
  assert.equal(builder.PACKAGE_VERSION, 3);
  assert.equal(manifest.slice.package_version, 3);
  assert.equal(sliceBuild.PACKAGE_VERSION, 3);

  const planCode = nodeNamed('Plan the bounded window').parameters.jsCode;
  const bindCode = nodeNamed('Bind the vintage window').parameters.jsCode;
  const buildCode = nodeNamed('Build and validate').parameters.jsCode;
  assert.ok(planCode.includes('const PACKAGE_VERSION = 3;'), 'the plan node fixes the version');
  assert.ok(planCode.includes('package_version: PACKAGE_VERSION'), 'the plan node publishes the version');
  assert.ok(planCode.includes('sessions: sessions'), 'the plan node hands the session list to the bind node');
  assert.ok(bindCode.includes('sessions: plan.sessions'), 'the bind node bounds on the last requested session');
  assert.ok(bindCode.includes('package_version: plan.package_version'), 'the bind node forwards it');
  assert.ok(
    bindCode.includes('input_cutoff_at_utc: bound.inputCutoffAtUtc'),
    'the bind node publishes the cutoff it used'
  );
  assert.ok(buildCode.includes('packageVersion: plan.package_version'), 'the build node passes it on');
  assert.ok(
    buildCode.includes('input_cutoff_at_utc: result.input_cutoff_at_utc'),
    'the build node publishes the cutoff the payload carries'
  );
  assert.ok(
    nodeNamed('Slice receipt').parameters.jsCode.includes('package_version: built.package_version'),
    'the receipt names the version that was written'
  );
  assert.ok(
    nodeNamed('Slice receipt').parameters.jsCode.includes('input_cutoff_at_utc: built.input_cutoff_at_utc'),
    'the receipt names the cutoff the slice was bounded on'
  );

  const runtime = loadRuntime();
  const { input } = sharedInputs(runtime);
  const viaRuntime = runtime.build(input);
  assert.equal(viaRuntime.verdict.ok, true, JSON.stringify(viaRuntime.verdict.errors));
  assert.equal(viaRuntime.package_version, 3);
  assert.equal(viaRuntime.payload.run.metadata.package_version, 3);
  assert.deepEqual(viaRuntime.payload.packages.map(record => record.package_version), [3, 3, 3, 3, 3, 3]);
  assert.equal(viaRuntime.input_cutoff_at_utc, '2026-11-30T05:00:00.000Z');
  assert.equal(viaRuntime.input_cutoff_session, '2026-11-30');

  // Storage refuses to rewrite version 1, but a run told to rebuild it still computes the old identity,
  // which is what makes the two versions comparable rather than just different.
  const asVersionOne = runtime.build({ ...input, packageVersion: 1 });
  assert.equal(asVersionOne.package_version, 1);
  asVersionOne.payload.packages.forEach((record, index) => {
    const current = viaRuntime.payload.packages[index];
    assert.equal(record.natural_key, current.natural_key);
    assert.notEqual(record.package_id, current.package_id);
    assert.notEqual(record.content_sha256, current.content_sha256);
    assert.equal(record.package_version, 1);
    assert.equal(current.package_version, 3);
  });
});

test('the CLI runner and the bundled runtime agree on the run identity of the capture', async () => {
  const runtime = loadRuntime();
  const { input } = sharedInputs(runtime);
  const viaRuntime = runtime.build(input);

  const cli = await runner.buildLiveSlice({
    window: builder.WINDOW,
    fetchImpl: replayFetch(),
    apiKey: 'TEST_KEY',
    sourceManifestId: 'manifest-dgs2-capture'
  });

  assert.equal(cli.verdict.ok, true, JSON.stringify(cli.verdict.errors));
  assert.equal(cli.run.run_key, viaRuntime.run_key);
  assert.equal(cli.payloadSha256, viaRuntime.payload_sha256);
  assert.equal(cli.realtimeEnd, capture.realtime_end);
  assert.equal(cli.payload.observations.length, viaRuntime.payload.observations.length);
  assert.equal(cli.payload.packages.length, viaRuntime.payload.packages.length);
  // The retrieval instant is the instant each path read ALFRED, so it legitimately differs; the
  // run key and the payload hash are what must agree, and they are computed without it.
  assert.deepEqual(
    cli.payload.evidence.map(record => record.observation_date),
    viaRuntime.payload.evidence.map(record => record.observation_date)
  );
  assert.equal(cli.payload.run.run_key, viaRuntime.payload.run.run_key);
  assert.equal(cli.payload.packages[0].package.content_sha256, viaRuntime.payload.packages[0].package.content_sha256);
});

test('the bundled runtime refuses a stale or empty vintage archive', () => {
  const runtime = loadRuntime();
  assert.throws(
    () => runtime.bindVintageEnd({ window: builder.WINDOW, vintageDates: ['2026-11-20'] }),
    /older than the requested window/
  );
  assert.throws(() => runtime.bindVintageEnd({ window: builder.WINDOW, vintageDates: [] }), /no DGS2 vintage dates/);
});

test('the committed capture keeps the api key out of the repository', () => {
  assert.match(capture.initial_release.request.url, /api_key=%5BREDACTED%5D/);
  assert.match(capture.vintage_matrix.request.url, /api_key=%5BREDACTED%5D/);
  assert.equal(/[0-9a-f]{32}/.test(JSON.stringify(capture)), false);
});
