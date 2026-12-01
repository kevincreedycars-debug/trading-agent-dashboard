'use strict';

// The generated n8n workflow is only trustworthy if it runs the same code as the CLI. These tests
// check the file is current, that the workflow stays disabled and manual, and that the bundle
// embedded in its Code nodes reproduces the library's payload and run key from the recorded ALFRED
// capture.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const slice = require('../lib/data_gatherer_first_slice/dgs2_slice');
const sliceBuild = require('../lib/data_gatherer_first_slice/slice_build');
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
      requestCount: 4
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
  assert.equal(manifest.workflow.active, false);
  assert.equal(manifest.workflow.trigger, 'manual');
  assert.equal(manifest.workflow.deployment_status, 'DISABLED_MANUAL');
});

test('the workflow stays disabled, manual and free of write-capable nodes', () => {
  assert.equal(workflow.active, false);
  assert.equal(workflow.settings.executionTimeout, 300);
  const types = [...new Set(workflow.nodes.map(node => node.type))].sort();
  assert.deepEqual(types, [
    'n8n-nodes-base.code',
    'n8n-nodes-base.httpRequest',
    'n8n-nodes-base.manualTrigger',
    'n8n-nodes-base.stickyNote'
  ]);
  const triggers = workflow.nodes.filter(node => /trigger|webhook|schedule|cron/i.test(node.type));
  assert.deepEqual(triggers.map(node => node.type), ['n8n-nodes-base.manualTrigger']);
  // No node type may be able to run a command, open a webhook or wake itself on a schedule.
  assert.equal(
    workflow.nodes.some(node => /executeCommand|start|webhook|schedule|cron/i.test(node.type)),
    false
  );
  assert.equal(workflow.nodes.filter(node => node.type === 'n8n-nodes-base.code').length, 4);
  const names = workflow.nodes.map(node => node.name);
  assert.equal(new Set(names).size, names.length, 'node names must be unique');
  assert.equal(workflow.nodes.filter(node => node.type === 'n8n-nodes-base.stickyNote').length, 2);
});

test('the node chain is the documented manual run', () => {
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
    assert.match(node.parameters.url, /^https:\/\/api\.stlouisfed\.org\/fred\//);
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
