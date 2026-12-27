'use strict';

// The USD LLM Analysis Challenger V1 workflow is only trustworthy if the file on disk is the build,
// if the twenty mornings are on the record before anything is paid for, and if the shipped node code
// runs: blinded in, one reply, twenty answers out, engine side checked against the sealed result.
// These tests rebuild the two data files and the workflow, run the four Code nodes the way n8n runs
// them, and hold the diagnostic to the design facts. Nothing here calls the model.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const challenger = require('../lib/layer1_backtesting/usd_llm_challenger_v1');
const builder = require('../scripts/build_usd_llm_challenger_v1_workflow');
const selectionScript = require('../scripts/select_usd_llm_challenger_v1_sample');

const root = path.resolve(__dirname, '..');
const workflowText = fs.readFileSync(builder.WORKFLOW_FILE, 'utf8');
const workflow = JSON.parse(workflowText);
const manifest = JSON.parse(fs.readFileSync(builder.MANIFEST_FILE, 'utf8'));
const selection = JSON.parse(fs.readFileSync(selectionScript.SELECTION_FILE, 'utf8'));
const snapshots = JSON.parse(fs.readFileSync(selectionScript.SNAPSHOTS_FILE, 'utf8'));

const byName = new Map(workflow.nodes.map(node => [node.name, node]));
const CHAIN = [
  'When clicking Execute workflow',
  'Load blinded sample',
  'Prepare blinded prompt',
  builder.MODEL.node,
  'Validate assessment',
  'Compare against the engine'
];
const CODE_NODES = [
  'Load blinded sample',
  'Prepare blinded prompt',
  'Validate assessment',
  'Compare against the engine'
];

function codeOf(name) {
  const node = byName.get(name);
  assert.ok(node, `the workflow has no node ${name}`);
  return node.parameters.jsCode;
}

function run(name, options) {
  const items = challenger.runCodeNode(codeOf(name), options);
  assert.equal(items.length, 1, `${name} returned ${items.length} items`);
  return items[0].json;
}

// A deterministic reply that the model might plausibly send: two frames of markdown around JSON,
// one band out of range, one NO_CALL that still carries a band, one trade answer that breaks the
// stated rule and one invented factor name. The Validate node must repair all of that on the record
// rather than throw a paid reply away.
function syntheticReply(sessionIds, fieldNames) {
  const answers = sessionIds.map((session_id, index) => {
    const slot = index % 4;
    if (slot === 0) {
      return { session_id, direction: 'BULLISH', band: 3, trade: true, key_factors: [fieldNames[0]], rationale: 'Broad dollar strength at the cut-off.' };
    }
    if (slot === 1) {
      return { session_id, direction: 'BEARISH', band: 2, trade: false, key_factors: [fieldNames[1]], rationale: 'Softer readings point the other way.' };
    }
    if (slot === 2) {
      return { session_id, direction: 'NO_CALL', band: 2, trade: false, key_factors: [], rationale: 'The supplied inputs do not separate the two sides.' };
    }
    return { session_id, direction: 'BULLISH', band: 9, trade: true, key_factors: ['not_a_supplied_field'], rationale: 'Most families read the same way this morning.' };
  });
  return '```json\n' + JSON.stringify({ sessions: answers }) + '\n```';
}

// The chain as n8n would walk it, with the one paid node replaced by the synthetic reply above.
// The item it returns is the shape the OpenAI node hands downstream for the Responses operation with
// simplify off: an output array holding a reasoning item and the message item, plus usage, status
// and the model that answered. The reasoning item comes first on purpose, so the Validate node has
// to pick the message item and not the reasoning one.
function responsesReply(content) {
  return {
    id: 'resp_synthetic',
    object: 'response',
    status: 'completed',
    model: builder.MODEL.model_id,
    reasoning: { effort: builder.MODEL.reasoning_effort, summary: null },
    output: [
      { type: 'reasoning', id: 'rs_synthetic', summary: [] },
      { type: 'message', id: 'msg_synthetic', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: content, annotations: [] }] }
    ],
    usage: {
      input_tokens: 12000,
      input_tokens_details: { cached_tokens: 0 },
      output_tokens: 2000,
      output_tokens_details: { reasoning_tokens: 1200 },
      total_tokens: 14000
    }
  };
}

function runChain() {
  const pack = run('Load blinded sample', { input: [{ json: {} }] });
  const prepared = run('Prepare blinded prompt', { input: [{ json: pack }] });
  const content = syntheticReply(prepared.session_ids, prepared.key_factor_names);
  const nodes = { 'Load blinded sample': [{ json: pack }] };
  const validated = run('Validate assessment', { input: [{ json: responsesReply(content) }], nodes });
  const compared = run('Compare against the engine', { input: [{ json: validated }], nodes });
  return { pack, prepared, content, validated, compared };
}

test('the committed sample files and workflow are the build, not a hand edit', () => {
  for (const script of [
    'scripts/select_usd_llm_challenger_v1_sample.js',
    'scripts/build_usd_llm_challenger_v1_workflow.js'
  ]) {
    const output = execFileSync(process.execPath, [path.join(root, script), '--check'], { cwd: root, encoding: 'utf8' });
    assert.match(output, /"ok": true/, `${script} --check did not confirm the committed files`);
  }
});

test('the twenty mornings are on the record, and the snapshots withhold them', () => {
  assert.equal(selection.rows.length, 20);
  assert.deepEqual(selection.rows.map(row => row.session_id), Array.from({ length: 20 }, (_, i) => `S${String(i + 1).padStart(2, '0')}`));
  const cohorts = selection.rows.reduce((counts, row) => {
    counts[row.cohort] = (counts[row.cohort] || 0) + 1;
    return counts;
  }, {});
  assert.deepEqual(cohorts, { engine_miss: 10, engine_hit: 10 });
  assert.equal(selection.frame.sessions, 84);
  assert.equal(selection.frame.engine_miss, 47);
  assert.equal(selection.frame.engine_hit, 37);
  // The record carries the whole-run DXY record beside the frame, so the sample can be read against it.
  assert.equal(selection.benchmarks.DXY.scored, 84);
  assert.equal(selection.benchmarks.DXY.hit, 37);
  assert.equal(selection.benchmarks.DXY.miss, 47);

  assert.equal(snapshots.sessions.length, 20);
  const snapshotsText = JSON.stringify(snapshots);
  for (const row of selection.rows) {
    assert.match(row.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(snapshotsText.includes(row.date), false, `the snapshot pack carries the date ${row.date}`);
  }
  // The pack's experiment block names the two cohorts, as the design record should; no morning does.
  const sessionsText = JSON.stringify(snapshots.sessions);
  assert.equal(sessionsText.includes('engine_miss'), false);
  assert.equal(sessionsText.includes('engine_hit'), false);
  assert.equal(sessionsText.includes('cohort'), false);
  assert.equal(sessionsText.includes('outcome'), false);
  for (const session of snapshots.sessions) {
    assert.deepEqual(Object.keys(session), challenger.SESSION_KEYS);
  }
});

test('the workflow is inactive, manual only, and has no other way in', () => {
  assert.deepEqual(Object.keys(workflow), ['name', 'active', 'settings', 'nodes', 'connections', 'pinData']);
  assert.equal(workflow.active, false);
  assert.equal(workflow.name, builder.WORKFLOW_NAME);
  assert.deepEqual(workflow.pinData, {});
  const triggers = workflow.nodes.filter(node => /trigger|webhook|schedule|cron/i.test(node.type));
  assert.deepEqual(triggers.map(node => node.type), ['n8n-nodes-base.manualTrigger']);
  for (const node of workflow.nodes) {
    assert.equal(/executeCommand|scheduleTrigger|webhook|cron|interval|telegram|emailSend/i.test(node.type), false, `${node.name} is not allowed here`);
  }
  const runtimeNodes = workflow.nodes.filter(node => node.type !== 'n8n-nodes-base.stickyNote').map(node => node.name);
  assert.deepEqual(runtimeNodes.slice().sort(), CHAIN.slice().sort());
  for (let index = 0; index < CHAIN.length - 1; index += 1) {
    assert.deepEqual(workflow.connections[CHAIN[index]], { main: [[{ node: CHAIN[index + 1], type: 'main', index: 0 }]] });
  }
  assert.equal(workflow.connections[CHAIN[CHAIN.length - 1]], undefined, 'the last node goes nowhere');
  assert.equal(manifest.workflow.active, false);
  assert.equal(manifest.workflow.trigger, 'manual');
  assert.equal(manifest.workflow.schedule, null);
});

test('the file is ASCII-only and no build placeholder survives in any node', () => {
  assert.equal(/[^\x00-\x7f]/.test(workflowText), false, 'the workflow file carries a non-ASCII character');
  for (const node of workflow.nodes) {
    if (!node.parameters || typeof node.parameters.jsCode !== 'string') continue;
    assert.equal(/__[A-Z][A-Z_]+__/.test(node.parameters.jsCode), false, `${node.name} still carries a placeholder`);
    assert.equal(/__CHUNK_END__/.test(node.parameters.jsCode), false, `${node.name} still carries a build sentinel`);
  }
});

let cachedChain = null;
function chainRun() {
  if (!cachedChain) cachedChain = runChain();
  return cachedChain;
}

test('the one model node carries the credential, the pinned system prompt and the Astra configuration', () => {
  const node = byName.get(builder.MODEL.node);
  assert.ok(node, 'the workflow has no model node');
  assert.equal(node.type, '@n8n/n8n-nodes-langchain.openAi');
  assert.equal(node.typeVersion, 2.3);

  // The first build left this node on the Chat Completions default with gpt-5-mini and a retry, and
  // the first manual execution stopped at HTTP 404 "The model `gpt-5-mini` has been deprecated".
  // These assertions hold the node on the Responses API, on the Astra model, at high reasoning, with
  // every tool off and with no automatic retry of a paid request.
  assert.equal(node.parameters.resource, 'text');
  assert.equal(node.parameters.operation, 'response');
  assert.equal(builder.MODEL.model_id, 'gpt-6.3-astra');
  assert.equal(node.parameters.modelId.value, builder.MODEL.model_id);
  assert.equal(node.parameters.modelId.mode, 'list');
  assert.equal(node.parameters.simplify, false, 'simplify must be off so the reply carries usage');
  assert.deepEqual(node.parameters.builtInTools, {});
  assert.deepEqual(node.parameters.options, { reasoning: { reasoningOptions: { effort: 'high', summary: 'none' } } });
  assert.equal(node.retryOnFail, false, 'a paid request must never be retried automatically');
  assert.equal(node.waitBetweenTries, undefined);
  assert.equal(workflowText.includes('gpt-5-mini'), false, 'the deprecated model id is still in the workflow');
  assert.equal(manifest.model.model_id, 'gpt-6.3-astra');
  assert.equal(manifest.model.api, 'OpenAI Responses API');
  assert.equal(manifest.model.reasoning_effort, 'high');
  assert.equal(manifest.model.built_in_tools, 'disabled');
  assert.equal(manifest.model.retry_on_fail, false);
  assert.deepEqual(node.credentials.openAiApi, { id: builder.MODEL.credential_id, name: builder.MODEL.credential_name });

  const { pack, prepared } = chainRun();
  const values = node.parameters.responses.values;
  assert.equal(values.length, 2);
  assert.deepEqual(values.map(value => [value.type, value.role]), [['text', 'system'], ['text', 'user']]);
  assert.equal(values[0].content, prepared.system_prompt, 'the system prompt pinned in the node is not the one Prepare writes');
  assert.equal(values[1].content, '={{ $json.user_prompt }}');
  assert.equal(manifest.prompts.system_sha256, builder.sha256(prepared.system_prompt));
  assert.equal(manifest.prompts.user_prompt_sha256, builder.sha256(prepared.user_prompt));
  assert.equal(manifest.sample.pack_sha256, builder.sha256(JSON.stringify(pack)));

  // No tool sub-node is connected, so nothing is offered to the model beyond the two messages.
  const connections = workflow.connections;
  const intoModel = Object.values(connections).filter(connection => connection.main)
    .flatMap(connection => connection.main.flat())
    .filter(link => link && link.node === builder.MODEL.node);
  assert.equal(intoModel.length, 1, 'the model node must have exactly one input, the prepared prompt');
  const external = workflow.nodes.filter(item => /openAi|httpRequest|langchain/i.test(item.type)).map(item => item.name);
  assert.deepEqual(external, [builder.MODEL.node], 'the workflow must carry exactly one external call');
});

test('the shipped nodes run blinded: twenty mornings in, twenty answers out, repairs recorded', () => {
  const { pack, prepared, validated } = chainRun();
  assert.equal(pack.schema, 'usd-l1-llm-challenger-v1-blinded-pack');
  assert.equal(pack.sessions.length, 20);
  assert.deepEqual(prepared.session_ids, pack.sessions.map(session => session.session_id));
  assert.equal(prepared.prompt_stats.sessions, 20);
  assert.equal(prepared.prompt_stats.fields, 24);
  assert.equal(prepared.prompt_stats.supplied_cells + prepared.prompt_stats.absent_cells, 20 * 24);

  for (const row of selection.rows) {
    assert.equal(prepared.user_prompt.includes(row.date), false, `the user prompt carries the date ${row.date}`);
    assert.equal(prepared.system_prompt.includes(row.date), false, `the system prompt carries the date ${row.date}`);
  }
  assert.equal(/\b(19|20)\d{2}-\d{2}-\d{2}\b/.test(prepared.user_prompt), false, 'the user prompt carries a calendar date');
  assert.equal(/\b(19|20)\d{2}-\d{2}-\d{2}\b/.test(prepared.system_prompt), false, 'the system prompt carries a calendar date');
  assert.equal(prepared.user_prompt.includes('engine_miss'), false);
  assert.equal(prepared.user_prompt.includes('engine_hit'), false);
  assert.equal(prepared.system_prompt.includes('engine_miss'), false);

  assert.equal(validated.assessment.length, 20);
  assert.equal(validated.validation.fences_stripped, true);
  assert.ok(validated.validation.repairs.length >= 3, 'the deliberate faults were not recorded as repairs');
  assert.equal(validated.model.model_id, builder.MODEL.model_id);
  assert.equal(validated.model.api, 'OpenAI Responses API');
  assert.equal(validated.model.reasoning_effort, 'high');
  assert.equal(validated.model.built_in_tools, 'disabled');
  assert.equal(validated.model.status, 'completed');
  assert.equal(validated.model.returned_model, builder.MODEL.model_id);
  assert.deepEqual(validated.model.tokens, {
    input_tokens: 12000,
    cached_input_tokens: 0,
    output_tokens: 2000,
    reasoning_tokens: 1200,
    total_tokens: 14000
  }, 'the usage block did not survive the Validate node');
  for (const answer of validated.assessment) {
    assert.ok(['BULLISH', 'BEARISH', 'NO_CALL'].includes(answer.direction), `bad direction on ${answer.session_id}`);
    if (answer.direction === 'NO_CALL') assert.equal(answer.band, null);
    else assert.ok(Number.isInteger(answer.band) && answer.band >= 1 && answer.band <= 5, `bad band on ${answer.session_id}`);
    assert.equal(answer.key_factors.includes('not_a_supplied_field'), false);
  }
});

test('the comparison scores the LLM and re-derives the engine on all twenty mornings', () => {
  const { compared, validated } = chainRun();
  assert.equal(compared.status, 'DIAGNOSTIC_ONLY');
  assert.equal(compared.research_only, true);
  assert.equal(compared.experiment_id, challenger.EXPERIMENT.id);
  assert.equal(compared.model.model_id, builder.MODEL.model_id);

  const diagnostic = compared.diagnostic;
  assert.equal(diagnostic.rows.length, 20);
  assert.deepEqual(diagnostic.sample.cohorts, { engine_miss: 10, engine_hit: 10 });
  assert.deepEqual(diagnostic.rows.map(row => row.session_id), selection.rows.map(row => row.session_id));
  assert.deepEqual(diagnostic.rows.map(row => row.date), selection.rows.map(row => row.date));
  assert.deepEqual(diagnostic.rows.map(row => row.cohort), selection.rows.map(row => row.cohort));

  // Ten hits and ten misses on DXY is the design of the sample. The Compare node throws unless its
  // one scoring rule reproduces the sealed result of every row, so reaching these numbers at all is
  // the engine cross-check.
  assert.equal(diagnostic.tallies.engine.DXY.sessions, 20);
  assert.equal(diagnostic.tallies.engine.DXY.hit, 10);
  assert.equal(diagnostic.tallies.engine.DXY.miss, 10);
  assert.equal(diagnostic.tallies.engine.DXY.scored, 20);
  // Two trades and eighteen abstentions with a direction held: the engine's answers on these mornings.
  assert.equal(diagnostic.agreement.engine_trades, 2);
  assert.equal(diagnostic.agreement.engine_abstained_with_direction, 18);
  assert.equal(
    compared.report_lines.includes('engine answers on these mornings: trade 2, abstained with a direction held 18'),
    true,
    'the report does not state the engine answers on the sample'
  );

  const llm = diagnostic.tallies.llm.DXY;
  assert.equal(llm.hit + llm.miss + llm.flat + llm.no_outcome + llm.no_call, 20);
  assert.equal(llm.no_call, 5, 'the synthetic reply answered NO_CALL on five mornings');
  assert.equal(llm.directional, 15);
  assert.equal(diagnostic.validation.repairs.length, validated.validation.repairs.length);
  assert.equal(compared.report_lines.length > 40, true);
  assert.equal(compared.report_lines[1].includes('DIAGNOSTIC_ONLY'), true);
  assert.equal(
    compared.report_lines.includes('model: gpt-6.3-astra via OpenAI, OpenAI Responses API at reasoning effort high, built-in tools disabled, one blinded request over 20 mornings'),
    true,
    'the report does not name the Astra model and the Responses configuration'
  );
  assert.equal(
    compared.report_lines.some(line => line.startsWith('model tokens: input 12000 (cached 0), output 2000 (reasoning 1200), total 14000')),
    true,
    'the report does not carry the token line'
  );
  assert.deepEqual(compared.model.tokens, validated.model.tokens, 'the token block did not reach the output');
});
