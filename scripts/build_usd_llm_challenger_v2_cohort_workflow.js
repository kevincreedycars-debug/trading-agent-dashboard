'use strict';

/**
 * Builds the disabled, manual-only n8n workflow "USD LLM Analysis Challenger V2 (cohort expansion)" and its manifest.
 *
 *   node scripts/build_usd_llm_challenger_v2_cohort_workflow.js [--check]
 *
 * The chain is the same shape as the V2 workflow: a manual trigger, the blinded pack embedded as data, a Code node
 * that writes the one prompt, one OpenAI "Message a model" call, a Code node that validates the reply, and a Code
 * node that hands the validated answers back. There is no answer key in this workflow: it scores nothing and prints
 * no verdict, and the comparison with the engine is built offline from the execution capture. `--check` rebuilds
 * everything and fails if the committed workflow file or manifest is stale.
 *
 * Nothing here calls the model. The first execution costs one paid request and is left to an explicit approval and
 * a click.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const challenger = require('../lib/layer1_backtesting/usd_llm_challenger_v2');
const cohort = require('../lib/layer1_backtesting/usd_llm_challenger_v2_cohort');
const v2Workflow = require('./build_usd_llm_challenger_v2_workflow');
const prepare = require('./prepare_usd_llm_challenger_v2_cohort');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'automation', 'n8n');
const WORKFLOW_FILE = path.join(OUT, 'usd-llm-analysis-challenger-v2-cohort.workflow.json');
const MANIFEST_FILE = path.join(OUT, 'usd-llm-analysis-challenger-v2-cohort.manifest.json');
const WORKFLOW_NAME = 'USD LLM Analysis Challenger V2 - cohort expansion (disabled, manual, research only)';
const TEMPLATE_DIR = 'automation/n8n/templates';
const MODEL = v2Workflow.MODEL;
const TEMPLATES = Object.freeze({
  prepare: 'usd-llm-challenger-v2-cohort-prepare-prompt.js',
  validate: 'usd-llm-challenger-v2-cohort-validate-assessment.js',
  handback: 'usd-llm-challenger-v2-cohort-handback.js'
});

/** What the one V2 request measured, at the rates read on 2026-12-27: the basis of the cost estimate below. */
const V2_MEASURED = Object.freeze({
  execution_id: '8308',
  sessions: 64,
  prompt_chars: 251908,
  input_tokens: 74137,
  cache_write_tokens: 74134,
  plain_input_tokens: 3,
  output_tokens: 7960,
  cost_usd: 1.059764,
  rates_usd_per_million: Object.freeze({ cache_write: 10, plain_input: 8, output: 40 })
});

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
}

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function asciiJson(value) {
  const escapes = /[\u007f-\uffff]/g;
  return `${JSON.stringify(value, null, 2).replace(escapes, (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`)}\n`;
}

function template(name) {
  const text = read(`${TEMPLATE_DIR}/${name}`);
  if (/__CHUNK_END__/.test(text)) throw new Error(`${name} still carries a build sentinel`);
  return text;
}

/** The prompts, computed by running the Prepare node's own code over the pack with the tests' own runner. */
function promptsOf(pack) {
  const prepareCode = template(TEMPLATES.prepare);
  const items = challenger.runCodeNode(prepareCode, { input: [{ json: pack }] });
  const result = items[0].json;
  if (!result || typeof result.system_prompt !== 'string' || typeof result.user_prompt !== 'string') {
    throw new Error('Prepare blinded prompt returned no prompts');
  }
  return { prepareCode, system_prompt: result.system_prompt, user_prompt: result.user_prompt, prompt_stats: result.prompt_stats };
}

/** The cost of the one request: the V2 measurement re-scaled to the prompt this pack builds. */
function costOf(promptStats) {
  const chars = promptStats.system_chars + promptStats.user_prompt_chars;
  const inputTokens = Math.round((chars * V2_MEASURED.input_tokens) / V2_MEASURED.prompt_chars);
  const outputTokens = Math.round((V2_MEASURED.output_tokens * promptStats.sessions) / V2_MEASURED.sessions);
  const rates = V2_MEASURED.rates_usd_per_million;
  const cacheBasis = (inputTokens * rates.cache_write + outputTokens * rates.output) / 1000000;
  const plainBasis = (inputTokens * rates.plain_input + outputTokens * rates.output) / 1000000;
  const round = (value) => Math.round(value * 100) / 100;
  return {
    requests: 1,
    basis:
      'the measured cost of the one V2 request (execution 8308): 74,134 cache-write tokens at $10/M, 3 plain input at $8/M and 7,960 output tokens at $40/M for a 251,908-character prompt of 64 mornings = $1.059764; the same character-to-token rate and the same output tokens per morning are applied here',
    prompt_chars: chars,
    system_chars: promptStats.system_chars,
    user_prompt_chars: promptStats.user_prompt_chars,
    mornings: promptStats.sessions,
    input_tokens_estimated: inputTokens,
    output_tokens_estimated: outputTokens,
    estimate_usd: {
      with_cache_write_rate: round(cacheBasis),
      at_plain_input_rate: round(plainBasis),
      band: `about $${round(plainBasis).toFixed(2)} to $${round(cacheBasis).toFixed(2)}`,
      to_budget: round(cacheBasis)
    },
    note: 'an estimate from the one measured request, not a quote: the exact figure is in the usage block the run returns'
  };
}

function loadCode(pack) {
  return [
    '// Node: "Load blinded sample". The blinded mornings of the cohort expansion and the research adjudication,',
    '// embedded so the workflow is whole and the one model call needs no file, no fetch and no clock.',
    '// Nothing here was typed by hand: scripts/build_usd_llm_challenger_v2_cohort_workflow.js derives it from',
    '// sealed dataset version 12, the verified research adjudication and the frozen configs, and the same script',
    '// with --check fails if this node drifts from that build. The pack carries no morning date, no engine answer',
    '// and no outcome.',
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

function messageNode(systemPrompt, sessions) {
  return {
    name: MODEL.node,
    type: '@n8n/n8n-nodes-langchain.openAi',
    typeVersion: 2.3,
    retryOnFail: MODEL.retry_on_fail,
    position: [480, 0],
    parameters: {
      resource: 'text',
      operation: MODEL.operation,
      modelId: {
        __rl: true,
        value: MODEL.model_id,
        mode: 'list',
        cachedResultName: MODEL.cached_result_name
      },
      responses: {
        values: [
          { type: 'text', role: 'system', content: systemPrompt },
          { type: 'text', role: 'user', content: '={{ $json.user_prompt }}' }
        ]
      },
      simplify: MODEL.simplify,
      builtInTools: {},
      options: {
        reasoning: {
          reasoningOptions: { effort: MODEL.reasoning_effort, summary: MODEL.reasoning_summary }
        }
      }
    },
    credentials: {
      openAiApi: { id: MODEL.credential_id, name: MODEL.credential_name }
    },
    notes:
      'The only paid call and the only external call in the workflow: one request carrying the system prompt above and the ' +
      sessions + ' blinded mornings plus the research adjudication, to ' + MODEL.model_id + ' on the repository OpenAI ' +
      'credential through the ' + MODEL.api + ' at reasoning effort ' + MODEL.reasoning_effort + ', built-in tools off ' +
      'and no custom tool connected. It runs when an operator clicks Execute, never on a schedule, and it is not retried ' +
      'automatically: a failed call is never repeated without a new click.'
  };
}

function workflow({ pack }) {
  const prompts = promptsOf(pack);
  const count = pack.sessions.length;
  const last = `S${String(count).padStart(2, '0')}`;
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
        `Returns the ${count} blinded mornings and the research adjudication as data. It reads no file, no clock and no network, and it carries no morning date, no engine answer and no outcome.`
    },
    {
      name: 'Prepare blinded prompt',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [240, 0],
      parameters: { jsCode: prompts.prepareCode },
      notes:
        'Builds the one request: the system prompt and the user prompt as strings, with the research adjudication carried whole. It refuses a pack that carries a calendar date or a forbidden key, and it never reads an answer key: this workflow carries none.'
    },
    messageNode(prompts.system_prompt, `${count}`),
    {
      name: 'Validate assessment',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [720, 0],
      parameters: { jsCode: validateCode() },
      notes:
        `Parses the reply as JSON, checks ${count} answers for S01 to ${last}, and repairs a field out of range with a written record instead of discarding a paid reply. The trade answer is read as given and never derived. A reply that cannot be matched to the ${count} mornings stops the run with the reply text.`
    },
    {
      name: 'Hand back the answers',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [960, 0],
      parameters: { jsCode: template(TEMPLATES.handback) },
      notes:
        'Returns the validated answers of the one paid request with the prompt statistics and the model usage block. It scores nothing, prints no verdict and writes nothing: the comparison is built offline from the execution capture.'
    },
    {
      name: 'Research only',
      type: 'n8n-nodes-base.stickyNote',
      typeVersion: 1,
      position: [-240, 320],
      parameters: {
        content:
          `Research only. The cohort expansion of USD LLM Analysis Challenger V2 asks one language model one blinded question about ${count} weekday mornings of sealed dataset version 12, with the research programme\u2019s final 25-factor adjudication supplied whole, and hands the answers back for an offline comparison against the engine. It changes no rule, weight, seal, workflow or dashboard, publishes no call and places no order. The definition is created inactive with one manual trigger: nothing wakes itself, and the only way to spend the paid request is to click Execute.`
      }
    },
    {
      name: 'What the model sees',
      type: 'n8n-nodes-base.stickyNote',
      typeVersion: 1,
      position: [240, 320],
      parameters: {
        content:
          `The model sees ${count} anonymised mornings, S01 to ${last}: the supplied observation values, the age of each reading in business days, whether a release calendar was staged, the FOMC statement label at the cut-off, the field dictionary, and the research adjudication whole. It never sees a calendar date of any morning, the engine direction, band or trade answer, any later market outcome, or which balanced comparison group any morning belongs to. No voting rule, weight, threshold, band formula or trade formula is supplied.`
      }
    }
  ];

  const chain = [
    'When clicking Execute workflow',
    'Load blinded sample',
    'Prepare blinded prompt',
    MODEL.node,
    'Validate assessment',
    'Hand back the answers'
  ];
  const connections = {};
  for (let index = 0; index < chain.length - 1; index += 1) {
    connections[chain[index]] = { main: [[{ node: chain[index + 1], type: 'main', index: 0 }]] };
  }

  return {
    name: WORKFLOW_NAME,
    active: false,
    // One high-effort reasoning request over a prompt carrying the adjudication whole and the cohort mornings: the
    // ceiling matches the V2 workflow so a long reply cannot be cut off while it is still running.
    settings: { timezone: 'Europe/London', executionTimeout: 1200 },
    nodes,
    connections,
    pinData: {}
  };
}

function manifestOf({ inputs, document, workflowId }) {
  const { pack, adjudication } = inputs;
  const prompts = promptsOf(pack);
  const coverage = prepare.coverageOf(pack);
  const reuse = prepare.reuseBlockOf(inputs.reuse);
  return {
    schema_version: 'usd-llm-challenger-v2-cohort-n8n-workflow-v1',
    built_on: '2026-12-27',
    research_only: true,
    builder: 'scripts/build_usd_llm_challenger_v2_cohort_workflow.js',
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
    experiment: {
      id: cohort.COHORT.id,
      title: cohort.COHORT.title,
      status: cohort.COHORT.status,
      research_only: cohort.COHORT.research_only,
      built_on: cohort.COHORT.built_on,
      seed: cohort.COHORT.seed,
      sample: cohort.COHORT.sample_tag,
      sessions: pack.sessions.length,
      cutoff_local: cohort.COHORT.cutoff_local,
      engine: cohort.COHORT.engine,
      benchmarks: cohort.COHORT.benchmark_order.slice()
    },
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
        factor_sections: adjudication.factor_sections,
        probes: adjudication.probes,
        supplied_whole: true,
        reading: challenger.RESEARCH_READING
      },
      leakage_scan: pack.research_adjudication.leakage_scan
    },
    sample: {
      sessions: pack.sessions.length,
      cohort_frame: 'data/usd-layer1-inputs/usd-l1-cohort-manifest-v1.json',
      cohort_frame_sha256: cohort.COHORT.manifest.sha256,
      selection_record: 'data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-selection.json',
      pack_file: 'data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-pack.json',
      pack_sha256: sha256(JSON.stringify(pack)),
      coverage: {
        cells: coverage.cells,
        supplied: coverage.supplied,
        absent: coverage.absent,
        mornings_complete: coverage.mornings_complete,
        mornings_with_a_gap: coverage.mornings_with_a_gap
      },
      reuse: {
        purchased_mornings: reuse.purchased_mornings,
        identical: reuse.identical,
        changed: reuse.changed,
        mornings_reused: reuse.mornings_reused,
        differing_field_counts: reuse.differing_field_counts
      }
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
    nodes: document.nodes.map((node) => ({ name: node.name, type: node.type })),
    cost: costOf(prompts.prompt_stats),
    paid_calls: {
      requested: false,
      approved: false,
      note:
        'One request to the model per execution: the cohort mornings and the research adjudication whole in one prompt. This build calls nothing; the first execution is an operator click after an explicit approval.'
    },
    notes: [
      'The blinded pack and the answer rows are computed from sealed dataset version 12, the verified research adjudication and the frozen configs; nothing about the sample or the document is typed by hand.',
      'The lookback universe of the payload is the 521 sealed sessions, the list the engine run itself reads; the V2 builder passed its 64 sample dates, which is why no purchased answer can be reused here.',
      'The research adjudication is supplied whole to the model: fetched from the repository, checked against the registered manifest by SHA-256 and byte count, scanned for session-outcome leakage, and carried in the prompt unedited.',
      'This workflow carries no answer key and scores nothing: the comparison against the engine and the ten balanced cohorts is built offline from the execution capture.',
      'One manual trigger, no schedule, no webhook, no Execute Command node and no write to any store; the definition is created inactive.',
      'A repeat execution costs one more request: the sample is fixed and nothing is cached between runs. The node carries retryOnFail false, so a failed request is never sent a second time on its own.'
    ]
  };
}

function main() {
  const inputs = prepare.buildInputs();
  const pack = inputs.pack;
  const document = workflow({ pack });
  const text = asciiJson(document);
  const current = fs.existsSync(WORKFLOW_FILE) ? fs.readFileSync(WORKFLOW_FILE, 'utf8').replace(/\r\n/g, '\n') : null;
  const previousText = fs.existsSync(MANIFEST_FILE)
    ? fs.readFileSync(MANIFEST_FILE, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
    : null;
  const previous = previousText ? JSON.parse(previousText) : null;
  const workflowId =
    process.env.USD_LLM_CHALLENGER_V2_COHORT_WORKFLOW_ID ||
    (previous && previous.workflow && previous.workflow.workflow_id) ||
    null;
  const manifest = manifestOf({ inputs, document, workflowId });
  const manifestText = asciiJson(manifest);

  if (process.argv.includes('--check')) {
    const stale = [];
    if (current !== text) stale.push(path.relative(ROOT, WORKFLOW_FILE));
    if (previousText !== manifestText) stale.push(path.relative(ROOT, MANIFEST_FILE));
    if (stale.length) {
      console.error(`${stale.join(' and ')} stale; run node scripts/build_usd_llm_challenger_v2_cohort_workflow.js`);
      process.exit(1);
    }
    console.log(JSON.stringify({
      ok: true,
      workflow: path.relative(ROOT, WORKFLOW_FILE).replace(/\\/g, '/'),
      workflow_bytes: text.length,
      prompts: manifest.prompts,
      cost: manifest.cost,
      sample: manifest.sample.coverage
    }, null, 2));
    return;
  }

  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(WORKFLOW_FILE, text, 'utf8');
  fs.writeFileSync(MANIFEST_FILE, manifestText, 'utf8');
  console.log(JSON.stringify({
    ok: true,
    workflow: path.relative(ROOT, WORKFLOW_FILE).replace(/\\/g, '/'),
    workflow_bytes: text.length,
    node_count: document.nodes.length,
    model: MODEL.model_id,
    adjudication_sha256: manifest.adjudication.sha256,
    prompt_stats: manifest.prompts.stats,
    system_prompt_sha256: manifest.prompts.system_sha256,
    user_prompt_sha256: manifest.prompts.user_prompt_sha256,
    pack_sha256: manifest.sample.pack_sha256,
    cost: manifest.cost,
    files: [WORKFLOW_FILE, MANIFEST_FILE].map((file) => path.relative(ROOT, file).replace(/\\/g, '/'))
  }, null, 2));
}

if (require.main === module) main();

module.exports = {
  WORKFLOW_NAME,
  WORKFLOW_FILE,
  MANIFEST_FILE,
  TEMPLATES,
  V2_MEASURED,
  promptsOf,
  costOf,
  workflow,
  manifestOf
};
