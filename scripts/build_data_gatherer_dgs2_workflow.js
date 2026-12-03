'use strict';

// Builds the disabled, manual-only n8n workflow for the bounded DGS2 first slice.
//
// The workflow is glue only. Everything that decides what a row, package or run key looks like is
// bundled from lib/data_gatherer_first_slice/*, so the workflow and
// scripts/run_data_gatherer_dgs2_first_slice.js compute the same slice from the same ALFRED bodies.
// The bundle hashes every bundled module and template into BUNDLE_SHA256, which a stored run receipt
// can be checked against.
//
// The generated workflow has no schedule trigger, no Execute Command node and no way to activate
// itself: active is false, and the two triggers are the manual one and one header-auth webhook that
// only answers while an owner has activated the workflow.
//
// tests/data_gatherer_n8n_workflow.test.js runs the generated bundle against the recorded ALFRED
// fixture and compares the payload with the CLI's, then checks the file is not stale.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const slice = require('../lib/data_gatherer_first_slice/dgs2_slice');
const sliceBuild = require('../lib/data_gatherer_first_slice/slice_build');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'automation', 'n8n');
const WORKFLOW_FILE = path.join(OUT, 'data-gatherer-dgs2-first-slice.workflow.json');
const MANIFEST_FILE = path.join(OUT, 'data-gatherer-dgs2-first-slice.manifest.json');

const BUNDLE_VERSION = 'data-gatherer-dgs2-first-slice-v1';
const WORKFLOW_NAME = 'Data gatherer - DGS2 first slice (disabled, manual)';

// The deployment state as n8n answered it, kept apart from the name its owner wrote and from the
// `active` field in the workflow file (which is the definition's default, not the deployment).
//
// On 2026-12-03 the owner asked that this authenticated on-demand workflow not be deactivated when a
// test finished: agent-operated execution was requested explicitly. A GET of
// `/api/v1/workflows/Bt1TfA0XXUNqiysi` at that point returned `active: true`, `updatedAt`
// 2026-12-03T06:47:30.452Z, a node list of manualTrigger + webhook + code/http/sticky nodes and no
// schedule, cron or interval node at all. So the honest status is ACTIVE_ON_DEMAND: the webhook route
// exists and is authenticated, nothing fires it on a timer, and every run is operator-initiated. The
// workflow's own name still says "disabled", which is why the conflict is recorded instead of smoothed
// over: only the owner can rename it, and renaming a live workflow is a write this lane must not make.
const DEPLOYMENT = Object.freeze({
  active: true,
  status: 'ACTIVE_ON_DEMAND',
  recurrence: 'none: no schedule, cron or interval node exists in the deployed workflow',
  on_demand: true,
  name_says_disabled: true,
  name_conflict:
    'the workflow name says "disabled"; the deployment is active. The name is a label its owner wrote and is the one thing about this deployment that is not accurate',
  deployed_definition_matches_committed: false,
  definition_drift:
    'the committed workflow file now carries the correct deployment sentence in its sticky note; the deployed definition still carries the old sentence. Only the sticky note differs - the nodes, the header-auth credential and the absence of a schedule are unchanged - and no live workflow change is authorised, so the definition is not pushed here',
  verified: {
    at: '2026-12-03',
    method: 'GET /api/v1/workflows/Bt1TfA0XXUNqiysi through scripts/n8n_api_call.ps1 (read-only)',
    active: true,
    updated_at: '2026-12-03T06:47:30.452Z',
    trigger_nodes: ['n8n-nodes-base.manualTrigger', 'n8n-nodes-base.webhook'],
    schedule_nodes: 0,
    webhook_authentication: 'headerAuth',
    webhook_credential_id: 'sG8ABbaxGzT3tQiL',
    note:
      'authentication and the absence of a recurring schedule were read from the deployment, not inferred from the file. The credential id is an id, not a secret'
  }
});

const ASSIGNMENT_DIR = 'docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2';
const FIXTURE_FILE = `${ASSIGNMENT_DIR}/first-slice/dgs2-session-package.fixture.json`;
const CONFIG_FILE = `${ASSIGNMENT_DIR}/assignment.config.json`;
// The first slice is bounded to the six sessions the assignment review agreed on. It is a window,
// not a rolling one: widening it is a new decision, not a rebuild.
const WINDOW = { start: '2026-11-23', end: '2026-11-30' };
const SOURCE_MANIFEST_NAME = 'FRED macro daily USD';
const FRED_BASE = 'https://api.stlouisfed.org/fred';
const SUPABASE_URL = 'https://eaolqbrlywczinfordvg.supabase.co';

// The on-demand trigger. It is a webhook rather than a schedule because the slice is a bounded,
// operator-initiated read: nothing should wake itself. The activity that matters is what happens
// after activation, and n8n answers no webhook at all while a workflow is inactive, so the deployed
// state is only ever "installed and inert" until an owner activates it.
const WEBHOOK_PATH = 'data-gatherer-dgs2-first-slice';
const WEBHOOK_NODE_NAME = 'On-demand webhook (header auth)';
const WEBHOOK_CREDENTIAL_NAME = 'DGS2 first slice webhook (data gatherer)';
// n8n records a webhookId per webhook node. It is fixed here so repeated builds and repeated updates
// do not churn it; a caller uses /webhook/<path>, never this id.
const WEBHOOK_ID = 'd3f7c1a2-6b04-5e91-8c47-2a9d5e0b7f13';

// The module closure of lib/data_gatherer_first_slice/slice_build.js, listed in dependency order so
// a reader can see exactly what the Code nodes run. builtin/node-crypto.js is the portable SHA-256:
// the Code node sandbox has no node:crypto.
const MODULES = [
  ['builtin/node-crypto.js', 'lib/data_gatherer_first_slice/sha256.js'],
  ['lib/data_gatherer_first_slice/dgs2_slice.js', 'lib/data_gatherer_first_slice/dgs2_slice.js'],
  ['lib/data_gatherer_first_slice/session_package.js', 'lib/data_gatherer_first_slice/session_package.js'],
  ['backtester/lib/usd_session_engine_interface.js', 'backtester/lib/usd_session_engine_interface.js'],
  ['lib/data_gatherer_first_slice/slice_build.js', 'lib/data_gatherer_first_slice/slice_build.js'],
  ['lib/data_gatherer_adapters/fred.js', 'lib/data_gatherer_adapters/fred.js']
];

// Templates shape node code and the runtime entry point, so they are hashed with the modules: a
// change to any of them changes what a deployed workflow computes and must change the bundle hash.
const TEMPLATE_FILES = [
  'data-gatherer-dgs2-runtime.tmpl',
  'data-gatherer-dgs2-plan.js',
  'data-gatherer-dgs2-bind.js',
  'data-gatherer-dgs2-build.js',
  'data-gatherer-dgs2-receipt.js'
];

function read(rel) {
  // Line endings are normalised, so the bundle hash does not depend on whether a checkout handed
  // back CRLF or LF: the same source files must always produce the same BUNDLE_SHA256.
  return fs
    .readFileSync(path.join(ROOT, rel), 'utf8')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n');
}

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function indent(text, spaces) {
  return text
    .split(/\r?\n/)
    .map(line => ' '.repeat(spaces) + line)
    .join('\n');
}

function writeJson(file, value) {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

// The workflow file stays ASCII-only. An em dash inside a node note must not depend on how the
// uploading client encodes a string body (PowerShell 5.1 sends one as Latin-1, which turns a
// multibyte character into a byte sequence n8n's JSON parser rejects with a bare 500).
function asciiJson(value) {
  const escapes = /[\u007f-\uffff]/g;
  return `${JSON.stringify(value, null, 2).replace(escapes, character => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`)}\n`;
}

function readJsonIfPresent(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

function template(name) {
  return read(`automation/n8n/templates/${name}`);
}

const SOURCES = MODULES.map(([id, file]) => ({
  id,
  file,
  source: read(file),
  stub: id === 'builtin/node-crypto.js'
}));
const SOURCE_FILES = SOURCES.map(entry => ({ path: entry.file, sha256: sha256(entry.source), stub: entry.stub }));
const TEMPLATE_SOURCES = TEMPLATE_FILES.map(name => ({
  path: `automation/n8n/templates/${name}`,
  sha256: sha256(template(name)),
  stub: false
}));
const ALL_SOURCE_FILES = SOURCE_FILES.concat(TEMPLATE_SOURCES);
const BUNDLE_SHA256 = sha256(JSON.stringify(ALL_SOURCE_FILES));

function sliceDefinition() {
  return slice.sliceDefinition({
    config: JSON.parse(read(CONFIG_FILE)),
    fixture: JSON.parse(read(FIXTURE_FILE))
  });
}

function moduleFunctions() {
  return SOURCES.map(entry =>
    [
      `    ${JSON.stringify(entry.id)}: function (module, exports, require) {`,
      indent(entry.source, 6),
      '    }'
    ].join('\n')
  ).join(',\n');
}

function buildBundle() {
  return template('data-gatherer-dgs2-runtime.tmpl')
    .replace('__BUNDLE_VERSION__', BUNDLE_VERSION)
    .replace('__BUNDLE_SHA256__', BUNDLE_SHA256)
    .replace('__SOURCE_FILES__', JSON.stringify(ALL_SOURCE_FILES, null, 2))
    .replace('__MODULES__', moduleFunctions());
}

// Each Code node carries the bundle plus its own glue: one Code node cannot see another one's scope.
function planCode(bundle, definition) {
  const glue = template('data-gatherer-dgs2-plan.js')
    .replace('__WINDOW__', JSON.stringify(WINDOW))
    .replace('__DEFINITION__', JSON.stringify(definition))
    .replace('__SOURCE_MANIFEST_NAME__', JSON.stringify(SOURCE_MANIFEST_NAME))
    .replace('__SERIES_ID__', JSON.stringify(definition.component.series_key))
    .replace('__PACKAGE_VERSION__', String(sliceBuild.PACKAGE_VERSION));
  return `${bundle}\n${glue}`;
}

function bindCode(bundle) {
  return `${bundle}\n${template('data-gatherer-dgs2-bind.js')}`;
}

function buildCode(bundle) {
  return `${bundle}\n${template('data-gatherer-dgs2-build.js')}`;
}

// The receipt node only reads the RPC's answer, so it needs no bundle.
function receiptCode() {
  return template('data-gatherer-dgs2-receipt.js');
}

// Credential ids are safe to commit: they name a credential, they are not a secret. An absent id
// leaves the node without a credential rather than embedding a key, and the manifest says so.
function credentialIds() {
  const meta = readJsonIfPresent(MANIFEST_FILE);
  const stored = (meta && meta.credentials) || {};
  return {
    fred: process.env.DATA_GATHERER_FRED_CREDENTIAL_ID || stored.fred || null,
    supabase: process.env.DATA_GATHERER_SUPABASE_CREDENTIAL_ID || stored.supabase || null,
    webhook: process.env.DATA_GATHERER_WEBHOOK_CREDENTIAL_ID || stored.webhook || null
  };
}

function fredNode({ name, position, url, jsonQuery, credentialId, notes }) {
  const node = {
    name,
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position,
    parameters: {
      method: 'GET',
      url,
      sendQuery: true,
      specifyQuery: 'json',
      jsonQuery,
      options: {
        timeout: 30000,
        response: { response: { responseFormat: 'json' } }
      }
    },
    notes
  };
  if (credentialId) {
    node.parameters.authentication = 'genericCredentialType';
    node.parameters.genericAuthType = 'httpQueryAuth';
    node.credentials = { httpQueryAuth: { id: credentialId, name: 'FRED ALFRED api key' } };
  }
  return node;
}

function supabaseGetNode({ name, position, url, credentialId, notes }) {
  const node = {
    name,
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position,
    parameters: {
      method: 'GET',
      url,
      options: {
        timeout: 30000,
        response: { response: { responseFormat: 'json' } }
      }
    },
    notes
  };
  if (credentialId) {
    node.parameters.authentication = 'predefinedCredentialType';
    node.parameters.nodeCredentialType = 'supabaseApi';
    node.credentials = { supabaseApi: { id: credentialId, name: 'Supabase service role (data gatherer)' } };
  }
  return node;
}

function supabaseRpcNode({ name, position, url, jsonBody, credentialId, notes }) {
  const node = {
    name,
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position,
    parameters: {
      method: 'POST',
      url,
      sendBody: true,
      specifyBody: 'json',
      jsonBody,
      options: {
        timeout: 120000,
        response: { response: { responseFormat: 'json' } }
      }
    },
    notes
  };
  if (credentialId) {
    node.parameters.authentication = 'predefinedCredentialType';
    node.parameters.nodeCredentialType = 'supabaseApi';
    node.credentials = { supabaseApi: { id: credentialId, name: 'Supabase service role (data gatherer)' } };
  }
  return node;
}

function workflow({ definition, bundle, credentials }) {
  // A webhook with no credential would be an unauthenticated write route, so the build refuses rather
  // than emitting one. The id names a credential in the n8n store; it is not a secret.
  if (!credentials.webhook) {
    throw new Error(
      'the on-demand webhook needs the DGS2 header-auth credential id: run scripts/bootstrap_data_gatherer_webhook_credential.ps1, then rebuild with DATA_GATHERER_WEBHOOK_CREDENTIAL_ID=<id>'
    );
  }

  const nodes = [
    {
      name: 'When clicking Execute workflow',
      type: 'n8n-nodes-base.manualTrigger',
      typeVersion: 1,
      position: [-720, 0],
      parameters: {},
      notes:
        'Operator trigger. The workflow is created inactive and keeps no schedule trigger and no Execute Command node: a green run here is an operator action, not a live deployment.'
    },
    {
      name: WEBHOOK_NODE_NAME,
      type: 'n8n-nodes-base.webhook',
      typeVersion: 2,
      position: [-720, -200],
      webhookId: WEBHOOK_ID,
      parameters: {
        httpMethod: 'POST',
        path: WEBHOOK_PATH,
        authentication: 'headerAuth',
        responseMode: 'lastNode',
        options: {}
      },
      credentials: { httpHeaderAuth: { id: credentials.webhook, name: WEBHOOK_CREDENTIAL_NAME } },
      notes:
        'On demand only: no schedule and no polling. n8n answers no webhook while the workflow is inactive, so an inactive workflow returns 404 and writes nothing. The header credential is the only gate; the request body is ignored because the window and the sessions are fixed in the plan node. The response is the slice receipt.'
    },
    {
      name: 'Plan the bounded window',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [-480, 0],
      parameters: { jsCode: planCode(bundle, definition) },
      notes:
        'Resolves the committed assignment definition into the six session dates and the ALFRED requests they need. No network call and no clock read: the requests are data for the HTTP nodes.'
    },
    fredNode({
      name: 'ALFRED vintage dates',
      position: [-240, 0],
      // The `=` is what makes this a parameter expression. Without it n8n sends the braces
      // literally, ALFRED answers 404 "Not Found" and the first real webhook run died here.
      url: `=${FRED_BASE}/{{ $json.vintage_dates_path }}`,
      jsonQuery: '={{ JSON.stringify($json.vintage_dates_query) }}',
      credentialId: credentials.fred,
      notes:
        'One bounded read of the DGS2 vintage archive. ALFRED refuses a realtime_end that is not a published vintage, so the observation window is closed on the newest one instead of on the wall clock.'
    }),
    {
      name: 'Bind the vintage window',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [0, 0],
      parameters: { jsCode: bindCode(bundle) },
      notes:
        'Closes both observation requests on the latest published vintage. A vintage older than the requested window stops the run here rather than answering a different question.'
    },
    fredNode({
      name: 'ALFRED initial releases',
      position: [240, 0],
      url: `=${FRED_BASE}/{{ $json.initial_release_path }}`,
      jsonQuery: '={{ JSON.stringify($json.initial_release_query) }}',
      credentialId: credentials.fred,
      notes:
        'output_type=4: the first release of every observation. Each row realtime_start is the vintage date in which the value first existed, which is the only availability evidence the slice may use.'
    }),
    fredNode({
      name: 'ALFRED vintage matrix',
      position: [480, 0],
      url: `=${FRED_BASE}/{{ $("Bind the vintage window").first().json.vintage_matrix_path }}`,
      jsonQuery: '={{ JSON.stringify($("Bind the vintage window").first().json.vintage_matrix_query) }}',
      credentialId: credentials.fred,
      notes:
        'output_type=2: the vintage matrix, read at the same vintage as the initial releases. A value in the matrix that no first release explains is a revision, not a new observation.'
    }),
    supabaseGetNode({
      name: 'Resolve source manifest',
      position: [720, 0],
      url:
        `${SUPABASE_URL}/rest/v1/historical_source_manifests` +
        '?select=id,manifest_name&manifest_name=eq.FRED%20macro%20daily%20USD&order=created_at.desc&limit=1',
      credentialId: credentials.supabase,
      notes:
        'Reuses the existing FRED macro provenance row instead of inventing a second one. The ingest RPC refuses a run whose source_manifest_id is missing or unknown, so an empty answer here stops the run.'
    }),
    {
      name: 'Build and validate',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [960, 0],
      parameters: { jsCode: buildCode(bundle) },
      notes:
        'Maps both ALFRED bodies through the same normalizers and builder the CLI uses, validates the slice and refuses it before any database call. The run key is stable over the source data, so a re-retrieval is a replay.'
    },
    supabaseRpcNode({
      name: 'Persist slice',
      position: [1200, 0],
      url: `${SUPABASE_URL}/rest/v1/rpc/data_gatherer_ingest_slice`,
      jsonBody: '={{ JSON.stringify({ payload: $json.payload }) }}',
      credentialId: credentials.supabase,
      notes:
        'The only write in the workflow, through the additive and idempotent ingest RPC. It needs the service role: the anon and authenticated roles cannot execute it. A changed package at the same version is refused, never overwritten.'
    }),
    {
      name: 'Slice receipt',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [1440, 0],
      parameters: { jsCode: receiptCode() },
      notes:
        'Refuses a stored receipt that does not describe the run that was just built, then prints the counts an operator needs. It writes nothing.'
    },
    {
      name: 'Research only',
      type: 'n8n-nodes-base.stickyNote',
      typeVersion: 1,
      position: [-720, 280],
      parameters: {
        content:
          'Research only. This workflow reads two bounded ALFRED responses for the six sessions of the DGS2 first slice and stores evidence, observations and session packages. It enables no schedule, publishes no dashboard call, places no order and claims no complete dataset. Deployment status is ACTIVE_ON_DEMAND: the webhook route exists and is authenticated with a header credential, nothing fires it on a timer, and every run is operator-initiated. A successful run is not evidence of a live pipeline.'
      }
    },
    {
      name: 'What is refused here',
      type: 'n8n-nodes-base.stickyNote',
      typeVersion: 1,
      position: [-240, 280],
      parameters: {
        content:
          'Refused before anything is stored: a vintage archive older than the requested window, a matrix read at a different vintage, a missing FRED macro source manifest, and any slice that fails its own validation. Refused by the RPC: a run without a real source manifest, and a package whose content changed at the same version.'
      }
    }
  ];

  const chain = [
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
  const connections = {};
  for (let index = 0; index < chain.length - 1; index += 1) {
    connections[chain[index]] = { main: [[{ node: chain[index + 1], type: 'main', index: 0 }]] };
  }
  // Both triggers enter the same plan node, so the webhook and the manual click run identical code.
  connections[WEBHOOK_NODE_NAME] = { main: [[{ node: chain[1], type: 'main', index: 0 }]] };

  return {
    name: WORKFLOW_NAME,
    active: false,
    settings: { timezone: 'Europe/London', executionTimeout: 300 },
    nodes,
    connections,
    pinData: {}
  };
}

function main() {
  const definition = sliceDefinition();
  const bundle = buildBundle();
  const credentials = credentialIds();
  const document = workflow({ definition, bundle, credentials });
  const text = asciiJson(document);
  // A checkout may hand back CRLF for the committed JSON; the comparison is on normalised text.
  const current = fs.existsSync(WORKFLOW_FILE)
    ? fs.readFileSync(WORKFLOW_FILE, 'utf8').replace(/\r\n/g, '\n')
    : null;

  if (process.argv.includes('--check')) {
    if (current !== text) {
      console.error(`${path.relative(ROOT, WORKFLOW_FILE)} is stale; run node scripts/build_data_gatherer_dgs2_workflow.js`);
      process.exit(1);
    }
    console.log(JSON.stringify({ ok: true, workflow: path.relative(ROOT, WORKFLOW_FILE), bundle_sha256: BUNDLE_SHA256 }, null, 2));
    return;
  }

  const previous = readJsonIfPresent(MANIFEST_FILE) || {};
  const workflowId = process.env.DATA_GATHERER_WORKFLOW_ID || previous.workflow && previous.workflow.workflow_id || null;
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(WORKFLOW_FILE, text, 'utf8');
  writeJson(MANIFEST_FILE, {
    schema_version: 'data-gatherer-dgs2-n8n-workflow-v1',
    workflow: {
      file: path.relative(ROOT, WORKFLOW_FILE).replace(/\\/g, '/'),
      name: WORKFLOW_NAME,
      workflow_id: workflowId,
      active: DEPLOYMENT.active,
      trigger: 'manual+webhook',
      triggers: ['manual', 'webhook'],
      deployment_status: DEPLOYMENT.status
    },
    deployment: DEPLOYMENT,
    webhook: {
      node: WEBHOOK_NODE_NAME,
      method: 'POST',
      path: WEBHOOK_PATH,
      url_path: `/webhook/${WEBHOOK_PATH}`,
      authentication: 'headerAuth',
      credential_type: 'httpHeaderAuth',
      credential_id: credentials.webhook,
      credential_name: WEBHOOK_CREDENTIAL_NAME,
      header_secret_stored_as: 'DGS2_WEBHOOK_TOKEN',
      response_mode: 'lastNode',
      request_body: 'ignored: the window and the six sessions are fixed in the plan node',
      activation_required: true,
      schedule: null
    },
    bundle: {
      version: BUNDLE_VERSION,
      sha256: BUNDLE_SHA256,
      source_files: ALL_SOURCE_FILES
    },
    slice: {
      assignment_id: definition.assignment.id,
      assignment_version: definition.assignment.version,
      assignment_config_sha256: definition.assignment_config_sha256,
      first_slice_id: definition.first_slice_id,
      component_id: definition.component.id,
      series_key: definition.component.series_key,
      window: WINDOW,
      package_version: sliceBuild.PACKAGE_VERSION,
      sessions: slice.sliceSessions(definition, WINDOW),
      source_manifest_name: SOURCE_MANIFEST_NAME,
      retrieval_mode: 'ALFRED_VINTAGE_SWEEP'
    },
    credentials: {
      fred: credentials.fred,
      supabase: credentials.supabase,
      webhook: credentials.webhook,
      storage: 'n8n credential store; the values never enter the repository'
    },
    nodes: document.nodes.map(node => ({ name: node.name, type: node.type })),
    notes: [
      'The Code nodes carry the same bundle as scripts/run_data_gatherer_dgs2_first_slice.js, so the two paths compute the same rows, packages and run key.',
      'The plan node fixes package_version 3: versions 1 and 2 are stored and unchanged, and this run bounds the same six sessions on the last requested session 05:00 Europe/London input cutoff instead of on the newest ALFRED vintage.',
      'The bundle replaces node:crypto with the portable SHA-256; tests/data_gatherer_sha256_portable.test.js pins it to the native digest.',
      'Two triggers only: the manual one and one header-auth webhook. No schedule, no polling and no Execute Command node, so nothing wakes itself and no run happens without an operator or a caller.',
      'The workflow is created inactive exactly as it is built. n8n answers no webhook while a workflow is inactive, so installing this file does not create a reachable route: activation is a separate, owner-level action, and the evidence artefact records whether it happened.',
      'The webhook responds with the slice receipt, so a caller reads the n8n execution id and the storage counts back from n8n rather than inventing them.',
      'The ALFRED api key, the Supabase service role and the webhook header token live in n8n credentials; only the credential ids are recorded here.'
    ]
  });

  console.log(
    JSON.stringify(
      {
        ok: true,
        bundle_sha256: BUNDLE_SHA256,
        bundle_bytes: bundle.length,
        workflow_bytes: text.length,
        node_count: document.nodes.length,
        workflow_id: workflowId,
        credentials: {
          fred: credentials.fred ? 'configured' : 'missing',
          supabase: credentials.supabase ? 'configured' : 'missing',
          webhook: credentials.webhook ? 'configured' : 'missing'
        },
        files: [WORKFLOW_FILE, MANIFEST_FILE].map(file => path.relative(ROOT, file).replace(/\\/g, '/'))
      },
      null,
      2
    )
  );
}

if (require.main === module) main();

module.exports = {
  ALL_SOURCE_FILES,
  BUNDLE_SHA256,
  BUNDLE_VERSION,
  MANIFEST_FILE,
  PACKAGE_VERSION: sliceBuild.PACKAGE_VERSION,
  SOURCE_MANIFEST_NAME,
  WEBHOOK_CREDENTIAL_NAME,
  WEBHOOK_ID,
  WEBHOOK_NODE_NAME,
  WEBHOOK_PATH,
  WINDOW,
  WORKFLOW_FILE,
  WORKFLOW_NAME,
  buildBundle,
  sliceDefinition,
  workflow
};
