'use strict';

// Builds the disabled, manual-only n8n workflow "USD LLM Analysis Challenger V2" and its manifest.
//
// The workflow is one chain: a manual trigger, the blinded pack embedded as data, a Code node that
// writes the one prompt the model receives, one OpenAI "Message a model" call, a Code node that
// validates the reply, and a Code node that compares the sixty-four answers with the frozen engine
// and writes the diagnostic. Nothing else runs: active is false, there is no schedule, no Execute
// Command node, no webhook and no write to any store.
//
// The pack, the answer key and the prompt digests are computed here from the sealed dataset version
// 12, the verified research adjudication and the frozen configs through
// lib/layer1_backtesting/usd_llm_challenger_v2.js, so the workflow and
// scripts/select_usd_llm_challenger_v2_sample.js carry the same sixty-four mornings. `--check`
// rebuilds everything and fails if the committed workflow file or manifest is stale.
//
// Nothing in this build calls the model. The first execution costs one paid request and is left to
// an explicit approval and a click.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const challenger = require('../lib/layer1_backtesting/usd_llm_challenger_v2');
const dataset = require('../lib/layer1_backtesting/usd_25f_versioned_dataset');
const execution = require('../lib/layer1_backtesting/usd_25f_intended_execution');
const scoring = require('../lib/layer1_backtesting/usd_25f_intended_scoring');
const engine = require('../backtester/lib/usd_layer1_backtester/engine_v1');
const f8 = require('../backtester/lib/usd_layer1_backtester/f8_fed_bias');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'automation', 'n8n');
const WORKFLOW_FILE = path.join(OUT, 'usd-llm-analysis-challenger-v2.workflow.json');
const MANIFEST_FILE = path.join(OUT, 'usd-llm-analysis-challenger-v2.manifest.json');
const WORKFLOW_NAME = 'USD LLM Analysis Challenger V2 (disabled, manual, research only)';
const TEMPLATE_DIR = 'automation/n8n/templates';
const V1_SELECTION = 'data/usd-layer1-inputs/usd-llm-challenger-v1-selection.json';
const PHASE22_RESULTS = 'data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json';

// The one model call: the same configuration V1 was moved to after the gpt-5-mini 404. The credential
// is the one the live USD Layer 1 Agent workflow already uses; only its id and display name are recorded
// here, never its value. The model id is a single string so a rebuild can switch it.
const MODEL = Object.freeze({
  provider: 'OpenAI',
  node: 'Message a model',
  model_id: 'gpt-6.3-astra',
  cached_result_name: 'GPT-6.3-ASTRA',
  api: 'OpenAI Responses API',
  operation: 'response',
  reasoning_effort: 'high',
  reasoning_summary: 'none',
  built_in_tools: 'disabled',
  simplify: false,
  retry_on_fail: false,
  credential_type: 'openAiApi',
  credential_id: 'VY1FMMlFQNwU3Ctt',
  credential_name: 'OpenAI account 2'
});

const TEMPLATES = Object.freeze({
  prepare: 'usd-llm-challenger-v2-prepare-prompt.js',
  validate: 'usd-llm-challenger-v2-validate-assessment.js',
  compare: 'usd-llm-challenger-v2-compare.js'
});

function read(rel) {
  // Line endings are normalised so the same sources always build the same bytes.
  return fs
    .readFileSync(path.join(ROOT, rel), 'utf8')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n');
}

function readJson(rel) {
  return JSON.parse(read(rel));
}

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

// The workflow file stays ASCII-only: an upload from PowerShell must not depend on how the client
// encodes a non-ASCII character.
function asciiJson(value) {
  const escapes = /[\u007f-\uffff]/g;
  return `${JSON.stringify(value, null, 2).replace(escapes, character => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`)}\n`;
}

function template(name) {
  const text = read(`${TEMPLATE_DIR}/${name}`);
  if (/__CHUNK_END__/.test(text)) throw new Error(`${name} still carries a build sentinel`);
  return text;
}

/**
 * The sixty-four mornings, the research document, the blinded pack and the answer key, from the sealed
 * dataset version 12 and the frozen configs. This is the one place the sample is drawn; the selection
 * record, the snapshots and the workflow are all projections of what this returns.
 */
function buildInputs(root = ROOT) {
  const version = challenger.EXPERIMENT.dataset_version;
  const loaded = dataset.loadSealedDataset({ version, root });
  const run = execution.runOverSealed({ version, root, loaded });
  const score = scoring.scoreRun({ perSession: run.per_session, loaded, root, version });
  const v1Dates = JSON.parse(fs.readFileSync(path.join(root, V1_SELECTION), 'utf8').replace(/^\uFEFF/, '')).rows.map(row => row.date);
  const selection = challenger.selectSample(score, v1Dates);
  const adjudication = challenger.verifyAdjudication(root);
  const phase22 = JSON.parse(fs.readFileSync(path.join(root, PHASE22_RESULTS), 'utf8').replace(/^\uFEFF/, ''));
  const ladderEligible = phase22.package_intake.level_eligibility.sessions_eligible_for_all_four_list;
  if (!Array.isArray(ladderEligible) || ladderEligible.length !== 41) {
    throw new Error(`the Phase 22 results must name the 41 ladder-eligible sessions, got ${ladderEligible && ladderEligible.length}`);
  }
  const dates = selection.picks.map(pick => pick.row.date).sort();
  const fieldsOf = execution.fieldsOf(loaded, dates);
  const archive = f8.loadArchive({ rootDir: root });
  const rulebook = readJson('config/usd_l1_factor_rulebook_v1.json');
  const seal = loaded.seal;
  const pack = challenger.packOf({ picks: selection.picks, fieldsOf, archive, cutoffFor: engine.cutoffFor, adjudication, rulebook, seal });
  const answerKey = challenger.answerKeyOf({ picks: selection.picks, score, run, seal, phase22, ladderEligible, adjudication });
  const selectionRecord = challenger.selectionOf({
    picks: selection.picks,
    frame: selection.frame,
    frameTotals: selection.frame_totals,
    pool: selection.pool,
    poolTotals: selection.pool_totals,
    excludedV1: selection.excluded_v1,
    score,
    run,
    seal,
    phase22,
    ladderEligible
  });
  return { loaded, run, score, selection, adjudication, phase22, ladderEligible, pack, answerKey, selectionRecord };
}

function loadCode(pack) {
  return [
    '// Node: "Load blinded sample". The sixty-four blinded mornings and the research adjudication,',
    '// embedded so the workflow is whole and the one model call needs no file, no fetch and no clock.',
    '// Nothing here was typed by hand: scripts/build_usd_llm_challenger_v2_workflow.js derives it from',
    '// the sealed dataset version 12, the verified research adjudication and the frozen configs, and the',
    '// same script with --check fails if this node drifts from that build. The pack carries no morning',
    '// date, no engine answer, no outcome and no balanced-sample flag.',
    `const pack = ${JSON.stringify(pack)};`,
    '',
    'return [{ json: pack }];',
    ''
  ].join('\n');
}

function validateCode() {
  const model = {
    provider: MODEL.provider,
    node: MODEL.node,
    model_id: MODEL.model_id,
    api: MODEL.api,
    reasoning_effort: MODEL.reasoning_effort,
    built_in_tools: MODEL.built_in_tools
  };
  return template(TEMPLATES.validate).replace('__MODEL__', () => JSON.stringify(model));
}

function compareCode(answerKey) {
  return template(TEMPLATES.compare).replace('__ANSWER_KEY__', () => JSON.stringify(answerKey));
}

/**
 * The prompts, computed by running the Prepare node's own code over the pack with the same tiny
 * runner the tests use. The digests in the manifest are the digests of the exact strings the node
 * will hand the model, so a change to any wording moves them.
 */
function promptsOf(pack) {
  const prepareCode = template(TEMPLATES.prepare);
  const items = challenger.runCodeNode(prepareCode, { input: [{ json: pack }] });
  const result = items[0].json;
  if (!result || typeof result.system_prompt !== 'string' || typeof result.user_prompt !== 'string') {
    throw new Error('Prepare blinded prompt returned no prompts');
  }
  return { prepareCode, system_prompt: result.system_prompt, user_prompt: result.user_prompt, prompt_stats: result.prompt_stats };
}

function messageNode(systemPrompt, model) {
  return {
    name: model.node,
    type: '@n8n/n8n-nodes-langchain.openAi',
    typeVersion: 2.3,
    retryOnFail: model.retry_on_fail,
    position: [480, 0],
    parameters: {
      resource: 'text',
      operation: model.operation,
      modelId: {
        __rl: true,
        value: model.model_id,
        mode: 'list',
        cachedResultName: model.cached_result_name
      },
      responses: {
        values: [
          { type: 'text', role: 'system', content: systemPrompt },
          { type: 'text', role: 'user', content: '={{ $json.user_prompt }}' }
        ]
      },
      simplify: model.simplify,
      builtInTools: {},
      options: {
        reasoning: {
          reasoningOptions: { effort: model.reasoning_effort, summary: model.reasoning_summary }
        }
      }
    },
    credentials: {
      openAiApi: { id: model.credential_id, name: model.credential_name }
    },
    notes:
      'The only paid call and the only external call in the workflow: one request carrying the system prompt above and the sixty-four blinded mornings plus the research adjudication, to ' +
      model.model_id + ' on the repository OpenAI credential through the ' + model.api + ' at reasoning effort ' +
      model.reasoning_effort + ', built-in tools off and no custom tool connected. It runs when an operator clicks Execute, never on a schedule, and it is not retried automatically: a failed call is never repeated without a new click.'
  };
}

function workflow({ pack, answerKey }) {
  const prompts = promptsOf(pack);
  const nodes = [
    {
      name: 'When clicking Execute workflow',
      type: 'n8n-nodes-base.manualTrigger',
      typeVersion: 1,
      position: [-240, 0],
      parameters: {},
      notes:
        'The only trigger. No schedule, webhook or polling node exists in this workflow, and the definition is created inactive, so a run happens only when an operator clicks Execute.'
    },
    {
      name: 'Load blinded sample',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [0, 0],
      parameters: { jsCode: loadCode(pack) },
      notes:
        'Returns the sixty-four blinded mornings and the research adjudication as data. It reads no file, no clock and no network, and it carries no morning date, no engine answer, no outcome and no balanced-sample flag.'
    },
    {
      name: 'Prepare blinded prompt',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [240, 0],
      parameters: { jsCode: prompts.prepareCode },
      notes:
        'Builds the one request: the system prompt and the user prompt as strings, with the research adjudication carried whole. It refuses a pack that carries a calendar date or a forbidden key, and it never reads the answer key.'
    },
    messageNode(prompts.system_prompt, MODEL),
    {
      name: 'Validate assessment',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [720, 0],
      parameters: { jsCode: validateCode() },
      notes:
        'Parses the reply as JSON, checks sixty-four answers for S01 to S64, and repairs a field out of range with a written record instead of discarding a paid reply. The trade answer is read as given and never derived. A reply that cannot be matched to the sixty-four sessions stops the run with the reply text.'
    },
    {
      name: 'Compare against the engine',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [960, 0],
      parameters: { jsCode: compareCode(answerKey) },
      notes:
        'Scores the sixty-four answers against the embedded answer key on the balanced primary sample and the extended sample alike, with one polarity and flat-band rule per benchmark across DXY, EURUSD, XAUUSD, NAS100 and BTC/USD, checks the engine side against the stored result of every row, names the L2L overlap, and prints the diagnostic and its caveats. It writes nothing and declares no verdict.'
    },
    {
      name: 'Research only',
      type: 'n8n-nodes-base.stickyNote',
      typeVersion: 1,
      position: [-240, 320],
      parameters: {
        content:
          'Research only. USD LLM Analysis Challenger V2 asks one language model one blinded question about sixty-four weekday mornings of sealed dataset version 12, with the research programme\u2019s final 25-factor adjudication supplied whole, and prints a diagnostic comparison. It changes no rule, weight, seal, workflow or dashboard, publishes no call and places no order. The definition is created inactive with one manual trigger: nothing wakes itself, and the only way to spend the paid request is to click Execute. The sample is written to the selection record before the first run.'
      }
    },
    {
      name: 'What the model sees',
      type: 'n8n-nodes-base.stickyNote',
      typeVersion: 1,
      position: [240, 320],
      parameters: {
        content:
          'The model sees sixty-four anonymised mornings, S01 to S64: the supplied observation values, the age of each reading in business days, whether a release calendar was staged, the FOMC statement label at the cut-off, the field dictionary, and the research adjudication whole. It never sees a calendar date of any morning, the engine direction, band or trade answer, any later market outcome, or which mornings belong to the balanced primary sample. No voting rule, weight, threshold, band formula or trade formula is supplied. Its reply is validated, repaired on a record, then compared with the engine on five benchmarks by one scoring rule.'
      }
    }
  ];

  const chain = [
    'When clicking Execute workflow',
    'Load blinded sample',
    'Prepare blinded prompt',
    MODEL.node,
    'Validate assessment',
    'Compare against the engine'
  ];
  const connections = {};
  for (let index = 0; index < chain.length - 1; index += 1) {
    connections[chain[index]] = { main: [[{ node: chain[index + 1], type: 'main', index: 0 }]] };
  }

  return {
    name: WORKFLOW_NAME,
    active: false,
    // The one paid call is a high-effort reasoning request over a longer prompt than V1's (the research
    // adjudication whole, sixty-four mornings). The ceiling is raised from V1's fifteen minutes to
    // twenty so a long high-effort reply cannot be cut off while it is still running: an abandoned
    // request is still billed and returns nothing.
    settings: { timezone: 'Europe/London', executionTimeout: 1200 },
    nodes,
    connections,
    pinData: {}
  };
}

function manifestOf({ inputs, document, workflowId }) {
  const { pack, answerKey, selectionRecord, adjudication } = inputs;
  const prompts = promptsOf(pack);
  const cohortCounts = {};
  const balancedCohortCounts = {};
  selectionRecord.rows.forEach(row => {
    cohortCounts[row.cohort] = (cohortCounts[row.cohort] || 0) + 1;
    if (row.balanced) balancedCohortCounts[row.cohort] = (balancedCohortCounts[row.cohort] || 0) + 1;
  });
  return {
    schema_version: 'usd-llm-challenger-v2-n8n-workflow-v1',
    workflow: {
      file: path.relative(ROOT, WORKFLOW_FILE).replace(/\\/g, '/'),
      name: WORKFLOW_NAME,
      workflow_id: workflowId,
      active: false,
      trigger: 'manual',
      triggers: ['manual'],
      schedule: null,
      deployment_status: workflowId ? 'REGISTERED_INACTIVE' : 'NOT_REGISTERED'
    },
    model: {
      provider: MODEL.provider,
      node: MODEL.node,
      model_id: MODEL.model_id,
      api: MODEL.api,
      reasoning_effort: MODEL.reasoning_effort,
      reasoning_summary: MODEL.reasoning_summary,
      built_in_tools: MODEL.built_in_tools,
      simplify: MODEL.simplify,
      retry_on_fail: MODEL.retry_on_fail,
      calls_per_execution: 1,
      credential_type: MODEL.credential_type,
      credential_id: MODEL.credential_id,
      credential_name: MODEL.credential_name,
      credential_value: 'stored in n8n; never in this repository'
    },
    experiment: selectionRecord.experiment,
    source: selectionRecord.source,
    adjudication: {
      document_id: adjudication.document_id,
      title: adjudication.title,
      repo_path: adjudication.repo_path,
      manifest_path: adjudication.manifest_path,
      source_branch: adjudication.source_branch,
      source_commit: adjudication.source_commit,
      registered_on: adjudication.registered_on,
      sha256: adjudication.sha256,
      bytes: adjudication.bytes,
      lines: adjudication.lines,
      characters: adjudication.characters,
      coverage: {
        headings: adjudication.headings.length,
        top_level_sections: adjudication.headings.filter(heading => /^\d+\.\s/.test(heading) || /^Complete candidate/.test(heading)),
        factor_sections: adjudication.factor_sections,
        probes: adjudication.probes,
        supplied_whole: true,
        reading: challenger.RESEARCH_READING
      },
      leakage_scan: pack.research_adjudication.leakage_scan
    },
    sample: {
      sessions: pack.sessions.length,
      cohorts: cohortCounts,
      balanced_primary: {
        sessions: selectionRecord.rows.filter(row => row.balanced).length,
        cohorts: balancedCohortCounts,
        rule: selectionRecord.selection_rule.balanced
      },
      frame: selectionRecord.frame,
      exclusion: selectionRecord.exclusion,
      untested_pool: selectionRecord.untested_pool,
      selection_rule: selectionRecord.selection_rule,
      selection_record: 'data/usd-layer1-inputs/usd-llm-challenger-v2-selection.json',
      snapshots: 'data/usd-layer1-inputs/usd-llm-challenger-v2-snapshots.json',
      pack_sha256: sha256(JSON.stringify(pack)),
      answer_key_sha256: sha256(JSON.stringify(answerKey)),
      ladder_eligible_in_sample: selectionRecord.l2l.sessions_in_sample_ladder_eligible
    },
    prompts: {
      system_sha256: sha256(prompts.system_prompt),
      user_prompt_sha256: sha256(prompts.user_prompt),
      stats: prompts.prompt_stats
    },
    templates: Object.keys(TEMPLATES).reduce((digests, key) => {
      digests[key] = sha256(template(TEMPLATES[key]));
      return digests;
    }, {}),
    nodes: document.nodes.map(node => ({ name: node.name, type: node.type })),
    paid_calls: {
      requested: false,
      approved: false,
      note:
        'One request to the model per execution, sixty-four mornings and the research adjudication whole in one prompt. This build calls nothing; the first execution is an operator click after an explicit approval.'
    },
    notes: [
      'The blinded pack and the answer key are computed from sealed dataset version 12, the verified research adjudication and the frozen configs; nothing about the sample or the document is typed by hand.',
      'The research adjudication is supplied whole to the model: fetched from the repository, checked against the registered manifest by SHA-256 and byte count, scanned for session-outcome leakage, and carried in the prompt unedited.',
      'No voting rule, weight, threshold, band lookup or trade formula is supplied in the V2 payload; the model answers its own direction, conviction, counter-narrative and trade view.',
      'The answer key lives only in the Compare node. It never reaches the model: the model node receives the system prompt and the prepared user prompt, and nothing else.',
      'The model sees sixty-four anonymised mornings S01 to S64 and never a date, the engine answer, an outcome or the balanced-sample flag.',
      'The sample is drawn by a committed sha256 seed and written to the selection record before the first run, so the sixty-four mornings and the balanced primary sample are on the record before anything is paid for.',
      'One manual trigger, no schedule, no webhook, no Execute Command node and no write to any store; the definition is created inactive.',
      'A repeat execution costs one more request: the sample is fixed and nothing is cached between runs. The node carries retryOnFail false, so a failed request is never sent a second time on its own.',
      'The two L2L mechanics tests are simulated offline from the exported assessments on the Phase 22 bid/ask tapes; the n8n run reports the eligible-session overlap and never reads the private tapes.',
      'Registration: the committed workflow file is posted to n8n as it stands except for the active key, which the public API rejects as read-only on create; n8n creates the workflow inactive, and the id returned is recorded here through USD_LLM_CHALLENGER_V2_WORKFLOW_ID at rebuild.'
    ]
  };
}

function main() {
  const inputs = buildInputs();
  const document = workflow({ pack: inputs.pack, answerKey: inputs.answerKey });
  const text = asciiJson(document);
  const current = fs.existsSync(WORKFLOW_FILE)
    ? fs.readFileSync(WORKFLOW_FILE, 'utf8').replace(/\r\n/g, '\n')
    : null;
  const previousText = fs.existsSync(MANIFEST_FILE)
    ? fs.readFileSync(MANIFEST_FILE, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
    : null;
  const previous = previousText ? JSON.parse(previousText) : null;
  const workflowId =
    process.env.USD_LLM_CHALLENGER_V2_WORKFLOW_ID ||
    (previous && previous.workflow && previous.workflow.workflow_id) ||
    null;
  const manifest = manifestOf({ inputs, document, workflowId });
  const manifestText = asciiJson(manifest);

  if (process.argv.includes('--check')) {
    const stale = [];
    if (current !== text) stale.push(path.relative(ROOT, WORKFLOW_FILE));
    if (previousText !== manifestText) stale.push(path.relative(ROOT, MANIFEST_FILE));
    if (stale.length) {
      console.error(`${stale.join(' and ')} stale; run node scripts/build_usd_llm_challenger_v2_workflow.js`);
      process.exit(1);
    }
    console.log(JSON.stringify({
      ok: true,
      workflow: path.relative(ROOT, WORKFLOW_FILE),
      workflow_bytes: text.length,
      prompts: manifest.prompts,
      adjudication_sha256: manifest.adjudication.sha256,
      sample: { sessions: manifest.sample.sessions, balanced: manifest.sample.balanced_primary.sessions },
      answer_key_sha256: manifest.sample.answer_key_sha256
    }, null, 2));
    return;
  }

  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(WORKFLOW_FILE, text, 'utf8');
  fs.writeFileSync(MANIFEST_FILE, manifestText, 'utf8');
  console.log(JSON.stringify({
    ok: true,
    workflow: path.relative(ROOT, WORKFLOW_FILE),
    workflow_bytes: text.length,
    node_count: document.nodes.length,
    model: MODEL.model_id,
    adjudication_sha256: manifest.adjudication.sha256,
    adjudication_bytes: manifest.adjudication.bytes,
    prompt_stats: manifest.prompts.stats,
    system_prompt_sha256: manifest.prompts.system_sha256,
    user_prompt_sha256: manifest.prompts.user_prompt_sha256,
    pack_sha256: manifest.sample.pack_sha256,
    answer_key_sha256: manifest.sample.answer_key_sha256,
    files: [WORKFLOW_FILE, MANIFEST_FILE].map(file => path.relative(ROOT, file).replace(/\\/g, '/'))
  }, null, 2));
}

if (require.main === module) main();

module.exports = {
  MODEL,
  WORKFLOW_NAME,
  WORKFLOW_FILE,
  MANIFEST_FILE,
  TEMPLATES,
  asciiJson,
  sha256,
  template,
  buildInputs,
  loadCode,
  validateCode,
  compareCode,
  promptsOf,
  workflow,
  manifestOf
};
