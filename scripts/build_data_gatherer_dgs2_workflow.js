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
const identity = require('../lib/data_gatherer_identity');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'automation', 'n8n');
const WORKFLOW_FILE = path.join(OUT, 'data-gatherer-dgs2-first-slice.workflow.json');

// Two workflow definitions are built from this one file. The first slice is the frozen six-session
// preparation slice (versions 1-3 are stored); the full window is the authorised 521-session
// collection that wrote dataset version 4, and its version 5 repair reads a warm-up. They are separate
// n8n workflows with separate webhook paths, so running one cannot overwrite or reinterpret another.
const TARGETS = Object.freeze({
  'first-slice': Object.freeze({
    id: 'first-slice',
    name: 'Data gatherer - DGS2 first slice (disabled, manual)',
    workflow_file: WORKFLOW_FILE,
    manifest_file: path.join(OUT, 'data-gatherer-dgs2-first-slice.manifest.json'),
    window: Object.freeze({ start: '2026-11-23', end: '2026-11-30' }),
    package_version: sliceBuild.PACKAGE_VERSION,
    evidence_window_days: null,
    warm_up_days: 0,
    webhook_path: 'data-gatherer-dgs2-first-slice',
    webhook_id: 'd3f7c1a2-6b04-5e91-8c47-2a9d5e0b7f13',
    webhook_credential_name: 'DGS2 first slice webhook (data gatherer)'
  }),
  'full-window': Object.freeze({
    id: 'full-window',
    name: 'Data gatherer - DGS2 full window (version 4, manual)',
    workflow_file: path.join(OUT, 'data-gatherer-dgs2-full-window.workflow.json'),
    manifest_file: path.join(OUT, 'data-gatherer-dgs2-full-window.manifest.json'),
    window: Object.freeze({ start: identity.EXPECTED.period.start, end: identity.EXPECTED.period.end }),
    package_version: 4,
    evidence_window_days: 30,
    // The version 4 definition is kept without a warm-up: it is the definition the stored version 4
    // was collected under, and the sealed version has to stay reproducible from it.
    warm_up_days: 0,
    webhook_path: 'data-gatherer-dgs2-full-window',
    webhook_id: 'a4c8e2f5-1d73-4b60-9e58-3c1f7d0a6b42',
    webhook_credential_name: 'DGS2 full window webhook (data gatherer)'
  }),
  // The repair: the same 521 sessions, the same declared transform, plus the seven calendar days
  // before the first session as operands. Built here so the defintion that produced version 5 is
  // committed beside the one that produced version 4, rather than the repair existing only in a shell.
  'full-window-v5': Object.freeze({
    id: 'full-window-v5',
    name: 'Data gatherer - DGS2 full window (version 5, warm-up, manual)',
    workflow_file: path.join(OUT, 'data-gatherer-dgs2-full-window-v5.workflow.json'),
    manifest_file: path.join(OUT, 'data-gatherer-dgs2-full-window-v5.manifest.json'),
    window: Object.freeze({ start: identity.EXPECTED.period.start, end: identity.EXPECTED.period.end }),
    package_version: 5,
    evidence_window_days: 30,
    warm_up_days: 7,
    // The recorded collection authorisation grants one request over 2024-11-25..2026-11-30. Seven
    // days before the first session is exactly that bound, so the plan can reach it but not past it.
    warm_up_floor: '2024-11-25',
    webhook_path: 'data-gatherer-dgs2-full-window-v5',
    webhook_id: 'c91d5b47-8e02-4a37-b6d1-7f0e4c2a9d58',
    webhook_credential_name: 'DGS2 full window v5 webhook (data gatherer)'
  }),
  // Version 6: the same 521 sessions and the same declared transform, with the warm-up widened to
  // eleven calendar days (read floor 2024-11-21) so 2024-12-02 and 2024-12-03 reach six released
  // operands. The observation request starts with the warm-up rather than at the fixed seven-day
  // lead, because ALFRED filters rows on the observation date: a seven-day observation window cannot
  // return an observation dated 2024-11-21 however wide realtime_start is set.
  'full-window-v6': Object.freeze({
    id: 'full-window-v6',
    name: 'Data gatherer - DGS2 full window (version 6, eleven-day warm-up, manual)',
    workflow_file: path.join(OUT, 'data-gatherer-dgs2-full-window-v6.workflow.json'),
    manifest_file: path.join(OUT, 'data-gatherer-dgs2-full-window-v6.manifest.json'),
    window: Object.freeze({ start: identity.EXPECTED.period.start, end: identity.EXPECTED.period.end }),
    package_version: 6,
    evidence_window_days: 30,
    warm_up_days: 11,
    // The owner lowered the read floor to 2024-11-21 on 2026-12-06 for this version only. Version 5
    // keeps its own floor, so its stored bytes stay reproducible from its own definition.
    warm_up_floor: '2024-11-21',
    webhook_path: 'data-gatherer-dgs2-full-window-v6',
    webhook_id: 'f27b6e03-5a41-4d8c-b9e7-3c6a1d5804fe',
    webhook_credential_name: 'DGS2 full window v6 webhook (data gatherer)'
  })
});

function targetFromArgv(argv = process.argv) {
  const named = (argv.find(argument => argument.startsWith('--target=')) || '').split('=')[1];
  const index = argv.indexOf('--target');
  const value = index >= 0 ? argv[index + 1] : named;
  const id = value === undefined || value === '' ? 'first-slice' : value;
  if (!TARGETS[id]) throw new Error(`--target must be one of ${Object.keys(TARGETS).join(', ')}, got ${JSON.stringify(id)}`);
  return TARGETS[id];
}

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
    'the committed first-slice file has moved on: it now carries the operation identity gate in the plan node and the batching node before the ingest. The deployed first-slice workflow still carries the earlier definition, because no live change to the frozen six-session slice is authorised and its stored packages must stay reproducible. The deployed workflow that collects new data is the full-window one (z86AFKZOhXoE3VxU), which was deployed from this code',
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

const FULL_WINDOW_DEPLOYMENT = Object.freeze({
  active: true,
  status: 'ACTIVE_ON_DEMAND',
  recurrence: 'none: no schedule, cron or interval node exists in the deployed workflow',
  on_demand: true,
  deployed_definition_matches_committed: true,
  verified: {
    at: '2026-12-06',
    method:
      'POST /api/v1/workflows, POST /api/v1/workflows/z86AFKZOhXoE3VxU/activate and PUT of the rebuilt definition through scripts/n8n_api_call.ps1, then the workflow was executed through its own authenticated webhook',
    workflow_id: 'z86AFKZOhXoE3VxU',
    active: true,
    updated_at: '2026-12-06T16:02:56.393Z',
    trigger_nodes: ['n8n-nodes-base.manualTrigger', 'n8n-nodes-base.webhook'],
    schedule_nodes: 0,
    webhook_authentication: 'headerAuth',
    webhook_credential_id: 'sG8ABbaxGzT3tQiL',
    executions: {
      success: ['7636'],
      refused: ['7637', '7638'],
      note:
        '7636 collected the full 521-session window through the workflow and stored nothing new because the same run already existed; 7637 (wrong model) and 7637/7638 (partial identity) stopped at the plan node, and their execution data shows only the webhook and plan nodes ran'
    }
  },
  definition_drift:
    'the deployed workflow carries the sources as they were when it was built. The bundle has since gained warm-up support (default 0) and a wider observation lead for a warm-up longer than seven days, neither of which changes a version 4 run: with warm_up_days 0 the request plan, the filter and the payload hash are the ones this definition describes. The version 5 and version 6 definitions are committed but not deployed: each needs its own workflow id and activation, which is an owner action'
});

const FULL_WINDOW_V5_DEPLOYMENT = Object.freeze({
  active: false,
  status: 'COMMITTED_NOT_DEPLOYED',
  recurrence: 'none: no schedule, cron or interval node exists in this definition',
  on_demand: true,
  deployed_definition_matches_committed: false,
  verified: null,
  note:
    'built and committed so the definition that produced dataset version 5 is reproducible from the repository. It has no n8n workflow id and no webhook credential yet, and its webhook path answers nothing until an owner creates and activates it. The version 5 collection was run through scripts/run_data_gatherer_dgs2_first_slice.js, which carries the same bundle, so the rows are the same code path'
});

const FULL_WINDOW_V6_DEPLOYMENT = Object.freeze({
  active: false,
  status: 'COMMITTED_NOT_DEPLOYED',
  recurrence: 'none: no schedule, cron or interval node exists in this definition',
  on_demand: true,
  deployed_definition_matches_committed: false,
  verified: null,
  note:
    'built and committed so the definition that produced dataset version 6 is reproducible from the repository. It has no n8n workflow id and no webhook credential, and its webhook path answers nothing until an owner creates and activates it. The version 6 collection was run through scripts/run_data_gatherer_dgs2_first_slice.js, which carries the same bundle and the same warm-up plan, so the stored rows are the same code path'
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
  ['lib/data_gatherer_identity_core.js', 'lib/data_gatherer_identity_core.js'],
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
  'data-gatherer-dgs2-chunk.js',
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

// The operation identity a workflow is built for, resolved from the assignment's own files. It is
// embedded in the plan node and checked on every run, so a caller cannot redirect the workflow.
function operationIdentityFor(target) {
  const resolved = identity.resolveAssignment({ root: ROOT });
  return identity.operationIdentityOf(resolved, { window: target.window });
}

// Each Code node carries the bundle plus its own glue: one Code node cannot see another one's scope.
function planCode(bundle, definition, operationIdentity, target) {
  const glue = template('data-gatherer-dgs2-plan.js')
    .replace('__WINDOW__', JSON.stringify(target.window))
    .replace('__DEFINITION__', JSON.stringify(definition))
    .replace('__SOURCE_MANIFEST_NAME__', JSON.stringify(SOURCE_MANIFEST_NAME))
    .replace('__SERIES_ID__', JSON.stringify(definition.component.series_key))
    .replace('__PACKAGE_VERSION__', JSON.stringify(target.package_version))
    .replace('__EVIDENCE_WINDOW_DAYS__', JSON.stringify(target.evidence_window_days))
    .replace('__WARM_UP_DAYS__', JSON.stringify(target.warm_up_days || 0))
    .replace('__WARM_UP_FLOOR__', JSON.stringify(target.warm_up_floor || null))
    .replace('__IDENTITY__', JSON.stringify(operationIdentity, null, 2));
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

// The chunk node only slices the built payload, so it needs no bundle either.
function chunkCode() {
  return template('data-gatherer-dgs2-chunk.js');
}

// Credential ids are safe to commit: they name a credential, they are not a secret. An absent id
// leaves the node without a credential rather than embedding a key, and the manifest says so.
function credentialIds(target = TARGETS['first-slice']) {
  const meta = readJsonIfPresent(target.manifest_file) || readJsonIfPresent(MANIFEST_FILE);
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

function workflow({ definition, bundle, credentials, target = TARGETS['first-slice'], operationIdentity }) {
  // A webhook with no credential would be an unauthenticated write route, so the build refuses rather
  // than emitting one. The id names a credential in the n8n store; it is not a secret.
  if (!credentials.webhook) {
    throw new Error(
      'the on-demand webhook needs the DGS2 header-auth credential id: run scripts/bootstrap_data_gatherer_webhook_credential.ps1, then rebuild with DATA_GATHERER_WEBHOOK_CREDENTIAL_ID=<id>'
    );
  }
  const webhookNodeName = target.id === 'first-slice' ? WEBHOOK_NODE_NAME : 'On-demand webhook (header auth)';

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
      name: webhookNodeName,
      type: 'n8n-nodes-base.webhook',
      typeVersion: 2,
      position: [-720, -200],
      webhookId: target.webhook_id,
      parameters: {
        httpMethod: 'POST',
        path: target.webhook_path,
        authentication: 'headerAuth',
        responseMode: 'lastNode',
        options: {}
      },
      credentials: { httpHeaderAuth: { id: credentials.webhook, name: target.webhook_credential_name } },
      notes:
        'On demand only: no schedule and no polling. n8n answers no webhook while the workflow is inactive, so an inactive workflow returns 404 and writes nothing. The header credential is the only gate. The request body cannot change the window, the sessions or the model, and a body that states a different identity is refused by the plan node before any provider request. The response is the slice receipt.'
    },
    {
      name: 'Plan the bounded window',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [-480, 0],
      parameters: { jsCode: planCode(bundle, definition, operationIdentity, target) },
      notes:
        'Checks the operation identity this workflow was built for, then resolves the committed assignment definition into the session dates and the ALFRED requests they need. No network call and no clock read: the requests are data for the HTTP nodes.'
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
    {
      name: 'Chunk the payload',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [1200, 0],
      parameters: { jsCode: chunkCode() },
      notes:
        'Splits the built payload into batches of at most 60 packages so no single ingest call exceeds the database statement timeout. Every batch carries the same run receipt; observations and evidence travel with the first batch. One item per batch is what makes n8n run the persist node once per batch.'
    },
    supabaseRpcNode({
      name: 'Persist slice',
      position: [1440, 0],
      url: `${SUPABASE_URL}/rest/v1/rpc/data_gatherer_ingest_slice`,
      jsonBody: '={{ JSON.stringify({ payload: $json.payload }) }}',
      credentialId: credentials.supabase,
      notes:
        'The only write in the workflow, through the additive and idempotent ingest RPC. It needs the service role: the anon and authenticated roles cannot execute it. A changed package at the same version is refused, never overwritten. It runs once per batch, because one 521-package call exceeds the statement timeout.'
    }),
    {
      name: 'Slice receipt',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [1680, 0],
      parameters: { jsCode: receiptCode() },
      notes:
        'Checks every batch answer, refuses a stored receipt that does not describe the run that was just built, sums the batch counts and prints what an operator needs. It writes nothing.'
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
    'Chunk the payload',
    'Persist slice',
    'Slice receipt'
  ];
  const connections = {};
  for (let index = 0; index < chain.length - 1; index += 1) {
    connections[chain[index]] = { main: [[{ node: chain[index + 1], type: 'main', index: 0 }]] };
  }
  // Both triggers enter the same plan node, so the webhook and the manual click run identical code.
  connections[webhookNodeName] = { main: [[{ node: chain[1], type: 'main', index: 0 }]] };

  return {
    name: target.name,
    active: false,
    settings: { timezone: 'Europe/London', executionTimeout: 300 },
    nodes,
    connections,
    pinData: {}
  };
}

function main() {
  const target = targetFromArgv();
  const definition = sliceDefinition();
  const operationIdentity = operationIdentityFor(target);
  const bundle = buildBundle();
  const credentials = credentialIds(target);
  const document = workflow({ definition, bundle, credentials, target, operationIdentity });
  const text = asciiJson(document);
  // A checkout may hand back CRLF for the committed JSON; the comparison is on normalised text.
  const current = fs.existsSync(target.workflow_file)
    ? fs.readFileSync(target.workflow_file, 'utf8').replace(/\r\n/g, '\n')
    : null;

  if (process.argv.includes('--check')) {
    if (current !== text) {
      console.error(`${path.relative(ROOT, target.workflow_file)} is stale; run node scripts/build_data_gatherer_dgs2_workflow.js --target ${target.id}`);
      process.exit(1);
    }
    console.log(JSON.stringify({ ok: true, target: target.id, workflow: path.relative(ROOT, target.workflow_file), bundle_sha256: BUNDLE_SHA256 }, null, 2));
    return;
  }

  const previous = readJsonIfPresent(target.manifest_file) || {};
  const workflowId = process.env.DATA_GATHERER_WORKFLOW_ID || (previous.workflow && previous.workflow.workflow_id) || null;
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(target.workflow_file, text, 'utf8');
  const deployment = target.id === 'first-slice'
    ? DEPLOYMENT
    : target.id === 'full-window-v5'
      ? FULL_WINDOW_V5_DEPLOYMENT
      : target.id === 'full-window-v6'
        ? FULL_WINDOW_V6_DEPLOYMENT
        : FULL_WINDOW_DEPLOYMENT;
  writeJson(target.manifest_file, {
    schema_version: 'data-gatherer-dgs2-n8n-workflow-v1',
    workflow: {
      file: path.relative(ROOT, target.workflow_file).replace(/\\/g, '/'),
      name: target.name,
      workflow_id: workflowId,
      active: deployment.active,
      trigger: 'manual+webhook',
      triggers: ['manual', 'webhook'],
      deployment_status: deployment.status
    },
    deployment,
    identity: operationIdentity,
    webhook: {
      node: target.id === 'first-slice' ? WEBHOOK_NODE_NAME : 'On-demand webhook (header auth)',
      method: 'POST',
      path: target.webhook_path,
      url_path: `/webhook/${target.webhook_path}`,
      authentication: 'headerAuth',
      credential_type: 'httpHeaderAuth',
      credential_id: credentials.webhook,
      credential_name: target.webhook_credential_name,
      header_secret_stored_as: 'DGS2_WEBHOOK_TOKEN',
      response_mode: 'lastNode',
      request_body: 'cannot change the window, the sessions or the model; a stated identity that conflicts with the workflow is refused before any provider request',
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
      window: target.window,
      package_version: target.package_version,
      evidence_window_days: target.evidence_window_days,
      warm_up_days: target.warm_up_days || 0,
      warm_up_floor: target.warm_up_floor || null,
      sessions: slice.sliceSessions(definition, target.window),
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
      `The plan node fixes package_version ${target.package_version}${target.evidence_window_days ? ` with a ${target.evidence_window_days}-day evidence window per package` : ''}${target.warm_up_days ? ` and reads the ${target.warm_up_days} calendar days before the first session as warm-up operands (never as sessions)` : ''}, and checks the operation identity before any provider request.`,
      'The bundle replaces node:crypto with the portable SHA-256; tests/data_gatherer_sha256_portable.test.js pins it to the native digest.',
      'Two triggers only: the manual one and one header-auth webhook. No schedule, no polling and no Execute Command node, so nothing wakes itself and no run happens without an operator or a caller.',
      'The workflow is created inactive exactly as it is built. n8n answers no webhook while a workflow is inactive, so installing this file does not create a reachable route: activation is a separate, owner-level action, and the evidence artefact records whether it happened.',
      'The webhook responds with the slice receipt, so a caller reads the n8n execution id and the storage counts back from n8n rather than inventing them.',
      'The ALFRED api key, the Supabase service role and the webhook header token live in n8n credentials; only the credential ids are recorded here.',
      'Identity protection: lib/data_gatherer_identity_core.js is bundled into the plan and build nodes, so a wrong-model, wrong-version, wrong-period or partially stated identity refuses before the first HTTP node and therefore before any write.'
    ]
  });

  console.log(
    JSON.stringify(
      {
        ok: true,
        target: target.id,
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
        files: [target.workflow_file, target.manifest_file].map(file => path.relative(ROOT, file).replace(/\\/g, '/'))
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
  TARGETS,
  WEBHOOK_CREDENTIAL_NAME,
  WEBHOOK_ID,
  WEBHOOK_NODE_NAME,
  WEBHOOK_PATH,
  WINDOW,
  WORKFLOW_FILE,
  WORKFLOW_NAME,
  buildBundle,
  operationIdentityFor,
  sliceDefinition,
  targetFromArgv,
  workflow
};

