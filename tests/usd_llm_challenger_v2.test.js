'use strict';

// The USD LLM Analysis Challenger V2 workflow is only trustworthy if the file on disk is the build, if
// the research adjudication in the prompt is the registered document byte for byte, if the sixty-four
// mornings and the balanced primary sample are on the record before anything is paid for, and if the
// shipped node code runs: blinded in, one reply, sixty-four answers out, engine side checked against the
// sealed result on all five benchmarks. Nothing here calls the model.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const challenger = require('../lib/layer1_backtesting/usd_llm_challenger_v2');
const builder = require('../scripts/build_usd_llm_challenger_v2_workflow');
const selectionScript = require('../scripts/select_usd_llm_challenger_v2_sample');

const root = path.resolve(__dirname, '..');
const workflowText = fs.readFileSync(builder.WORKFLOW_FILE, 'utf8');
const workflow = JSON.parse(workflowText);
const manifest = JSON.parse(fs.readFileSync(builder.MANIFEST_FILE, 'utf8'));
const selection = JSON.parse(fs.readFileSync(selectionScript.SELECTION_FILE, 'utf8'));
const snapshots = JSON.parse(fs.readFileSync(selectionScript.SNAPSHOTS_FILE, 'utf8'));
const adjudicationText = fs.readFileSync(path.join(root, challenger.ADJUDICATION.repo_path), 'utf8');

const byName = new Map(workflow.nodes.map(node => [node.name, node]));
const CHAIN = [
  'When clicking Execute workflow',
  'Load blinded sample',
  'Prepare blinded prompt',
  builder.MODEL.node,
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

// A deterministic reply that the model might plausibly send: markdown fences, a conviction out of
// range, a NO_CALL that still carries a conviction, an abstention_reason on a directional call, a
// non-boolean trade answer, a trade answer on a low conviction (the trade is the analyst's own and must
// be read as given) and an invented factor name. The Validate node must repair all of that on the record.
function syntheticReply(sessionIds, fieldNames) {
  const answers = sessionIds.map((session_id, index) => {
    const slot = index % 4;
    if (slot === 0) {
      return {
        session_id, direction: 'BULLISH', conviction: 3, trade: true, key_factors: [fieldNames[0]],
        counter_narrative: 'Rate expectations could reverse before the next cut-off.',
        rationale: 'Broad dollar strength at the cut-off.', abstention_reason: null
      };
    }
    if (slot === 1) {
      return {
        session_id, direction: 'BEARISH', conviction: 2, trade: true, key_factors: [fieldNames[1]],
        counter_narrative: 'The move could be absorbed before the session ends.',
        rationale: 'Softer readings point the other way.', abstention_reason: null
      };
    }
    if (slot === 2) {
      return {
        session_id, direction: 'NO_CALL', conviction: 2, trade: false, key_factors: [],
        counter_narrative: 'Missing readings might be hiding a clear signal.',
        rationale: 'The supplied inputs do not separate the two sides.', abstention_reason: 'conflicting_evidence'
      };
    }
    return {
      session_id, direction: 'BULLISH', conviction: 9, trade: 'yes', key_factors: ['not_a_supplied_field', fieldNames[3], fieldNames[0], fieldNames[1], fieldNames[2]],
      counter_narrative: 'Most families read the same way this morning.',
      rationale: 'Most families read the same way this morning.', abstention_reason: 'no_clear_edge'
    };
  });
  return '```json\n' + JSON.stringify({ sessions: answers }) + '\n```';
}

// The chain as n8n would walk it, with the one paid node replaced by the synthetic reply above.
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
      input_tokens: 87000,
      input_tokens_details: { cached_tokens: 0, cache_write_tokens: 86980 },
      output_tokens: 8000,
      output_tokens_details: { reasoning_tokens: 1500 },
      total_tokens: 95000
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
    'scripts/select_usd_llm_challenger_v2_sample.js',
    'scripts/build_usd_llm_challenger_v2_workflow.js'
  ]) {
    const output = execFileSync(process.execPath, [path.join(root, script), '--check'], { cwd: root, encoding: 'utf8' });
    assert.match(output, /"ok": true/, `${script} --check did not confirm the committed files`);
  }
});

test('the research adjudication pin matches the registered document and the pack carries it whole', () => {
  const verified = challenger.verifyAdjudication(root);
  assert.equal(verified.sha256, '7f71c76ff2f61db03be0b2ef2c4a13f4c4b1a03b496cc4a3fea73a266731ff76');
  assert.equal(verified.bytes, 140703);
  assert.equal(verified.lines, 780);
  assert.equal(verified.factor_sections.length, 25);
  assert.equal(verified.probes, 182);
  assert.equal(verified.text, adjudicationText);

  const adjudication = snapshots.research_adjudication;
  assert.equal(adjudication.identity.sha256, verified.sha256);
  assert.equal(adjudication.identity.bytes, 140703);
  assert.equal(adjudication.identity.lines, 780);
  assert.equal(adjudication.text, adjudicationText, 'the pack does not carry the registered document byte for byte');
  assert.equal(adjudication.leakage_scan.calendar_dates, 0);
  assert.deepEqual(adjudication.leakage_scan.session_dates_present, []);
  assert.deepEqual(adjudication.leakage_scan.answer_key_words, []);
  assert.equal(manifest.adjudication.sha256, verified.sha256);
  assert.equal(manifest.adjudication.coverage.supplied_whole, true);
  assert.equal(manifest.adjudication.coverage.factor_sections.length, 25);
  // The document's own caveats survive: the disposition, the blocker and the unresolved parameters.
  assert.match(adjudication.text, /insufficient exact-session and incremental evidence/);
  assert.match(adjudication.text, /CONFIG_BLOCKED/);
  assert.match(adjudication.text, /No present bullish\/bearish call, numerical factor weight/);
});

test('the sample is all 64 untested mornings, with a balanced primary of 27 hits and 27 misses', () => {
  assert.equal(selection.rows.length, 64);
  assert.deepEqual(selection.rows.map(row => row.session_id), Array.from({ length: 64 }, (_, i) => `S${String(i + 1).padStart(2, '0')}`));
  assert.equal(selection.frame.sessions, 84);
  assert.equal(selection.frame.engine_hit, 37);
  assert.equal(selection.frame.engine_miss, 47);
  assert.equal(selection.exclusion.sessions, 20, 'the twenty V1 mornings must be excluded');
  assert.equal(selection.untested_pool.sessions, 64);
  assert.equal(selection.untested_pool.engine_hit, 27);
  assert.equal(selection.untested_pool.engine_miss, 37);

  const cohorts = selection.rows.reduce((counts, row) => {
    counts[row.cohort] = (counts[row.cohort] || 0) + 1;
    return counts;
  }, {});
  assert.deepEqual(cohorts, { engine_hit: 27, engine_miss: 37 });
  const balanced = selection.rows.filter(row => row.balanced);
  assert.equal(balanced.length, 54);
  assert.deepEqual(balanced.reduce((counts, row) => {
    counts[row.cohort] = (counts[row.cohort] || 0) + 1;
    return counts;
  }, {}), { engine_hit: 27, engine_miss: 27 });

  // V1's twenty dates are on the record and none of them is in the sample.
  const v1 = JSON.parse(fs.readFileSync(path.join(root, 'data/usd-layer1-inputs/usd-llm-challenger-v1-selection.json'), 'utf8'));
  const v1Dates = new Set(v1.rows.map(row => row.date));
  assert.equal(selection.exclusion.dates.length, 20);
  for (const row of selection.rows) {
    assert.match(row.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(v1Dates.has(row.date), false, `V1 already used ${row.date}`);
  }
  // The balanced draw depends on the seed alone: the 27 misses are the lowest sha256(seed|balanced_miss|date).
  const seed = challenger.EXPERIMENT.seed;
  const misses = selection.rows.filter(row => row.cohort === 'engine_miss');
  const ranked = misses.map(row => ({ row, digest: challenger.sha256(`${seed}|balanced_miss|${row.date}`) }))
    .sort((a, b) => a.digest.localeCompare(b.digest) || a.row.date.localeCompare(b.row.date));
  assert.ok(ranked.slice(0, 27).every(entry => entry.row.balanced === true));
  assert.ok(ranked.slice(27).every(entry => entry.row.balanced === false));

  // The blinded pack withholds the date, the engine answer, the outcome and the balanced flag.
  assert.equal(snapshots.sessions.length, 64);
  const sessionsText = JSON.stringify(snapshots.sessions);
  for (const row of selection.rows) {
    assert.equal(sessionsText.includes(row.date), false, `the pack carries the date ${row.date}`);
  }
  for (const flag of ['engine_hit', 'engine_miss', 'balanced', 'cohort', 'outcome']) {
    assert.equal(sessionsText.includes(flag), false, `the blinded sessions carry ${flag}`);
  }
  for (const session of snapshots.sessions) {
    assert.deepEqual(Object.keys(session), challenger.SESSION_KEYS);
  }
});

test('the L2L overlap is the real one: two sample mornings inside the 41 ladder-eligible sessions', () => {
  const ladder = selection.l2l.sessions_in_sample_ladder_eligible;
  assert.deepEqual(ladder.map(entry => entry.date).sort(), ['2026-10-05', '2026-11-06']);
  assert.equal(selection.l2l.ladder_eligible_sessions.length, 41);
  const answerKey = builder.buildInputs().answerKey;
  const inSample = answerKey.rows.filter(row => row.ladder_eligible);
  assert.equal(inSample.length, 2);
  assert.equal(answerKey.l2l.eligible_sessions.length, 41);
  assert.equal(answerKey.l2l.engine_called_in_ladder_window.length, 6);
  assert.equal(selection.rows.filter(row => row.ladder_eligible).length, 2);
});

test('the workflow is inactive, manual only, ASCII-only, and has no other way in', () => {
  assert.deepEqual(Object.keys(workflow), ['name', 'active', 'settings', 'nodes', 'connections', 'pinData']);
  assert.equal(workflow.active, false);
  assert.equal(workflow.name, builder.WORKFLOW_NAME);
  assert.deepEqual(workflow.pinData, {});
  assert.equal(/[^\x00-\x7f]/.test(workflowText), false, 'the workflow file carries a non-ASCII character');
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
  for (const node of workflow.nodes) {
    if (!node.parameters || typeof node.parameters.jsCode !== 'string') continue;
    assert.equal(/__[A-Z][A-Z_]+__/.test(node.parameters.jsCode), false, `${node.name} still carries a placeholder`);
  }
});

let cachedChain = null;
function chainRun() {
  if (!cachedChain) cachedChain = runChain();
  return cachedChain;
}

test('the one model node is Astra on the Responses API at high effort, with the prompt pinned by digest', () => {
  const node = byName.get(builder.MODEL.node);
  assert.equal(node.type, '@n8n/n8n-nodes-langchain.openAi');
  assert.equal(node.typeVersion, 2.3);
  assert.equal(node.parameters.resource, 'text');
  assert.equal(node.parameters.operation, 'response');
  assert.equal(builder.MODEL.model_id, 'gpt-6.3-astra');
  assert.equal(node.parameters.modelId.value, 'gpt-6.3-astra');
  assert.equal(node.parameters.simplify, false);
  assert.deepEqual(node.parameters.builtInTools, {});
  assert.deepEqual(node.parameters.options, { reasoning: { reasoningOptions: { effort: 'high', summary: 'none' } } });
  assert.equal(node.retryOnFail, false);
  assert.deepEqual(node.credentials.openAiApi, { id: builder.MODEL.credential_id, name: builder.MODEL.credential_name });
  assert.equal(manifest.model.model_id, 'gpt-6.3-astra');
  assert.equal(manifest.model.api, 'OpenAI Responses API');
  assert.equal(manifest.model.reasoning_effort, 'high');
  assert.equal(manifest.model.built_in_tools, 'disabled');
  assert.equal(manifest.model.retry_on_fail, false);

  const { pack, prepared } = chainRun();
  const values = node.parameters.responses.values;
  assert.equal(values.length, 2);
  assert.deepEqual(values.map(value => [value.type, value.role]), [['text', 'system'], ['text', 'user']]);
  assert.equal(values[0].content, prepared.system_prompt, 'the pinned system prompt is not the one Prepare writes');
  assert.equal(values[1].content, '={{ $json.user_prompt }}');
  assert.equal(manifest.prompts.system_sha256, builder.sha256(prepared.system_prompt));
  assert.equal(manifest.prompts.user_prompt_sha256, builder.sha256(prepared.user_prompt));
  assert.equal(manifest.sample.pack_sha256, builder.sha256(JSON.stringify(pack)));
  const external = workflow.nodes.filter(item => /openAi|httpRequest|langchain/i.test(item.type)).map(item => item.name);
  assert.deepEqual(external, [builder.MODEL.node], 'the workflow must carry exactly one external call');
});

test('the prompt carries the research document whole and no rulebook, formula or scoring recipe', () => {
  const { pack, prepared } = chainRun();
  const payload = JSON.parse(prepared.user_prompt);
  assert.equal(payload.research_adjudication.text, adjudicationText);
  assert.equal(payload.research_adjudication.identity.sha256, challenger.ADJUDICATION.sha256);
  assert.equal(payload.research_adjudication.identity.bytes, 140703);
  assert.equal(payload.sessions.length, 64);
  assert.equal(payload.conviction_scale['1'], 'a slight lean you would not act on');
  assert.deepEqual(payload.abstention_reasons, ['conflicting_evidence', 'missing_inputs', 'no_clear_edge']);
  assert.deepEqual(Object.keys(payload.output_contract.session), [
    'session_id', 'direction', 'conviction', 'trade', 'key_factors', 'counter_narrative', 'rationale', 'abstention_reason'
  ]);
  assert.equal(payload.research_sections.length, 25);
  assert.equal(payload.research_sections.filter(section => section.fields.length > 0).length >= 18, true);

  // The V1 rulebook block is gone: the payload has no adjudicator and no band scale.
  assert.equal('adjudicator' in payload, false);
  assert.equal('band_scale' in payload, false);
  assert.equal(pack.adjudicator, undefined);

  // Nothing outside the research text states a rule, a weight, a threshold or a formula.
  const authored = JSON.stringify(Object.assign({}, payload, {
    research_adjudication: Object.assign({}, payload.research_adjudication, { text: '' })
  }));
  const banned = ['net_score', 'deadband', 'min_agreement', 'min_participation', 'vote_rule', 'trade_rule',
    'volatility_gate', 'adjudicator', 'E6', 'RG-4', 'agreement', 'at least 3', 'band is at least'];
  for (const token of banned) {
    assert.equal(authored.includes(token), false, `the V2-authored payload carries ${token}`);
    assert.equal(prepared.system_prompt.includes(token), false, `the system prompt carries ${token}`);
  }

  // No calendar date anywhere in either message, and none of the 64 mornings' dates.
  assert.equal(/\b(19|20)\d{2}-\d{2}-\d{2}\b/.test(prepared.user_prompt), false);
  assert.equal(/\b(19|20)\d{2}-\d{2}-\d{2}\b/.test(prepared.system_prompt), false);
  for (const row of selection.rows) {
    assert.equal(prepared.user_prompt.includes(row.date), false, `the user prompt carries the date ${row.date}`);
    assert.equal(prepared.system_prompt.includes(row.date), false, `the system prompt carries the date ${row.date}`);
  }
  assert.equal(prepared.user_prompt.includes('engine_hit'), false);
  assert.equal(prepared.user_prompt.includes('engine_miss'), false);
  assert.equal(prepared.system_prompt.includes('engine_hit'), false);
  assert.equal(prepared.prompt_stats.sessions, 64);
  assert.equal(prepared.prompt_stats.fields, 24);
  assert.equal(prepared.prompt_stats.supplied_cells + prepared.prompt_stats.absent_cells, 64 * 24);
  assert.equal(prepared.prompt_stats.research_adjudication_chars, adjudicationText.length);
});

test('the shipped nodes run blinded: 64 mornings in, 64 answers out, repairs recorded', () => {
  const { pack, prepared, validated } = chainRun();
  assert.equal(pack.schema, 'usd-l1-llm-challenger-v2-blinded-pack');
  assert.equal(pack.sessions.length, 64);
  assert.deepEqual(prepared.session_ids, pack.sessions.map(session => session.session_id));
  assert.equal(prepared.session_ids[0], 'S01');
  assert.equal(prepared.session_ids[63], 'S64');

  assert.equal(validated.assessment.length, 64);
  assert.equal(validated.validation.fences_stripped, true);
  assert.equal(validated.validation.repairs.length, 96, 'the deliberate faults were not recorded as repairs');
  assert.deepEqual(validated.validation.direction_counts, { BULLISH: 32, BEARISH: 16, NO_CALL: 16 });
  assert.deepEqual(validated.validation.conviction_counts, { '2': 16, '3': 16, '5': 16, null: 16 });
  assert.equal(validated.validation.trades, 48);
  assert.deepEqual(validated.validation.abstention_reason_counts, { conflicting_evidence: 16, null: 48 });
  assert.equal(validated.validation.counter_narratives, 64);
  assert.equal(validated.model.model_id, builder.MODEL.model_id);
  assert.equal(validated.model.api, 'OpenAI Responses API');
  assert.equal(validated.model.reasoning_effort, 'high');
  assert.equal(validated.model.built_in_tools, 'disabled');
  assert.equal(validated.model.status, 'completed');
  assert.equal(validated.model.returned_model, builder.MODEL.model_id);
  assert.equal(validated.model.tokens.input_tokens, 87000);
  assert.equal(validated.model.tokens.cache_write_tokens, 86980);
  assert.equal(validated.model.tokens.reasoning_tokens, 1500);

  for (const answer of validated.assessment) {
    assert.ok(['BULLISH', 'BEARISH', 'NO_CALL'].includes(answer.direction), `bad direction on ${answer.session_id}`);
    if (answer.direction === 'NO_CALL') {
      assert.equal(answer.conviction, null);
      assert.equal(answer.abstention_reason, 'conflicting_evidence');
    } else {
      assert.ok(Number.isInteger(answer.conviction) && answer.conviction >= 1 && answer.conviction <= 5, `bad conviction on ${answer.session_id}`);
      assert.equal(answer.abstention_reason, null);
    }
    assert.equal(answer.key_factors.includes('not_a_supplied_field'), false);
    assert.ok(answer.key_factors.length <= 3);
    assert.equal(typeof answer.trade, 'boolean');
    assert.ok(answer.counter_narrative.length > 0);
    assert.ok(answer.rationale.length > 0);
  }
  // The trade answer is the analyst's own: a BEARISH conviction 2 with trade true was kept, not derived.
  const lowConvictionTrade = validated.assessment.find(answer => answer.direction === 'BEARISH');
  assert.equal(lowConvictionTrade.conviction, 2);
  assert.equal(lowConvictionTrade.trade, true);
});

test('the comparison scores the LLM and re-derives the engine on both samples and five benchmarks', () => {
  const { compared, validated } = chainRun();
  assert.equal(compared.status, 'DIAGNOSTIC_ONLY');
  assert.equal(compared.research_only, true);
  assert.equal(compared.experiment_id, challenger.EXPERIMENT.id);
  assert.equal(compared.model.model_id, builder.MODEL.model_id);

  const diagnostic = compared.diagnostic;
  assert.equal(diagnostic.rows.length, 64);
  assert.equal(diagnostic.samples.extended.sessions, 64);
  assert.equal(diagnostic.samples.balanced.sessions, 54);
  assert.deepEqual(diagnostic.sample.cohorts, { engine_miss: 37, engine_hit: 27 });
  assert.deepEqual(diagnostic.sample.balanced_cohorts, { engine_miss: 27, engine_hit: 27 });
  assert.deepEqual(diagnostic.rows.map(row => row.session_id), selection.rows.map(row => row.session_id));
  assert.deepEqual(diagnostic.rows.map(row => row.date), selection.rows.map(row => row.date));
  assert.equal(diagnostic.rows.filter(row => row.balanced).length, 54);
  assert.deepEqual(Object.keys(diagnostic.benchmarks).sort(), ['BTCUSD', 'DXY', 'EURUSD', 'NAS100', 'XAUUSD']);
  assert.equal(diagnostic.benchmarks.BTCUSD.flat_band_pct, 0.553);

  // The engine side is re-derived from the polarity rule inside the Compare node and checked against the
  // sealed answer key of every row; reaching these numbers at all is that cross-check.
  assert.equal(diagnostic.samples.extended.engine.DXY.hit, 27);
  assert.equal(diagnostic.samples.extended.engine.DXY.miss, 37);
  assert.equal(diagnostic.samples.extended.engine.DXY.scored, 64);
  assert.equal(diagnostic.samples.balanced.engine.DXY.hit, 27);
  assert.equal(diagnostic.samples.balanced.engine.DXY.miss, 27);
  assert.equal(diagnostic.samples.balanced.engine.DXY.scored, 54);

  const llm = diagnostic.samples.extended.llm.DXY;
  assert.equal(llm.hit + llm.miss + llm.flat + llm.no_outcome + llm.no_call, 64);
  assert.equal(llm.no_call, 16);
  assert.equal(llm.directional, 48);
  assert.equal(diagnostic.abstention.no_call, 16);
  assert.equal(diagnostic.abstention.no_call_rate_pct, 25);
  assert.equal(diagnostic.abstention.covered, 48);
  assert.deepEqual(diagnostic.abstention.reasons, { conflicting_evidence: 16 });
  assert.equal(diagnostic.abstention.covered_by_benchmark.DXY.scored, llm.scored);

  assert.deepEqual(diagnostic.conviction.counts, { '2': 16, '3': 16, '5': 16 });
  assert.equal(diagnostic.conviction.null_count, 16);
  assert.equal(diagnostic.conviction.mean_on_directional_calls, 3.3333);
  assert.equal(diagnostic.conviction.by_band_on_primary['5'].sessions, 16);

  assert.equal(diagnostic.agreement.llm_trades, 48);
  assert.equal(diagnostic.agreement.engine_trades, selection.rows.filter(row => row.engine.trade).length);
  assert.equal(diagnostic.agreement.engine_abstained_with_direction, 64 - diagnostic.agreement.engine_trades);
  assert.equal(diagnostic.l2l_overlap.sample_ladder_eligible_count, 2);
  assert.deepEqual(diagnostic.l2l_overlap.sample_sessions_ladder_eligible.map(entry => entry.date).sort(), ['2026-10-05', '2026-11-06']);
  assert.equal(diagnostic.l2l_overlap.ladder_eligible_sessions, 41);
  assert.equal(diagnostic.l2l_overlap.engine_called_in_ladder_window_count, 6);

  assert.equal(diagnostic.validation.repairs.length, validated.validation.repairs.length);
  assert.equal(compared.report_lines[1].includes('DIAGNOSTIC_ONLY'), true);
  assert.equal(
    compared.report_lines.includes('model: gpt-6.3-astra via OpenAI, OpenAI Responses API at reasoning effort high, built-in tools disabled, one blinded request over 64 mornings'),
    true,
    'the report does not name the Astra model and the Responses configuration'
  );
  assert.equal(compared.report_lines.some(line => line.includes('supplied whole and unedited')), true);
  assert.equal(compared.report_lines.some(line => line.includes(challenger.ADJUDICATION.sha256)), true);
  assert.equal(compared.report_lines.some(line => line.startsWith('L2L overlap: 2 of the 64 mornings')), true);
  assert.equal(compared.report_lines.some(line => line.startsWith('abstentions: LLM NO_CALL on 16 of 64 (25.00%)')), true);
  assert.equal(
    compared.report_lines.some(line => line.startsWith('model tokens: input 87000 (cached 0) (cache write 86980), output 8000 (reasoning 1500), total 95000')),
    true,
    'the report does not carry the token line'
  );
  assert.deepEqual(compared.model.tokens, validated.model.tokens, 'the token block did not reach the output');
});

// --- L2L export and mechanics --------------------------------------------------------------------------

const l2l = require('../lib/layer1_backtesting/usd_llm_challenger_v2_l2l');
const bidAsk = require('../lib/layer1_backtesting/l2l_reclaim_bid_ask');
const exporter = require('../scripts/export_usd_llm_challenger_v2_assessments');
const phase22 = JSON.parse(fs.readFileSync(path.join(root, 'data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json'), 'utf8'));

test('the side rule maps a dollar call to the ladder side identically for both models', () => {
  assert.equal(l2l.sideOfDirection('BULLISH'), 'short');
  assert.equal(l2l.sideOfDirection('bearish'), 'long');
  assert.equal(l2l.sideOfDirection('NO_CALL'), null);
  assert.throws(() => l2l.sideOfDirection('UP'));
  const overlap = l2l.overlapOf(selection.l2l.ladder_eligible_sessions, selection.rows.map(row => row.date));
  assert.deepEqual(overlap, ['2026-10-05', '2026-11-06']);
});

test('the L2L simulation passes the model side through the Phase 22 mechanics unchanged', () => {
  const session = { date: '2026-10-05', cutoff_at_utc: '2026-10-05T04:00:00Z', endpoint_at_utc: '2026-10-06T04:00:00Z' };
  const start = Date.parse(session.cutoff_at_utc);
  const closes = [100.5, 100.4, 99.5, 100.3, 100.4, 100.5, 101.5, 102.5];
  const tape = closes.map((close, index) => {
    const open = index === 0 ? close : closes[index - 1];
    const high = Math.max(open, close) + 0.02;
    const low = Math.min(open, close) - 0.02;
    const spread = 0.05;
    return {
      time_utc: new Date(start + index * 300000).toISOString(),
      bid: { open, high, low, close },
      ask: { open: open + spread, high: high + spread, low: low + spread, close: close + spread }
    };
  });
  const levels = [98, 99, 100, 101, 102];
  const points = { EURUSD: 0.01, XAUUSD: 0.01, NAS100: 0.01, BTCUSD: 0.01 };
  const levelsByLane = { EURUSD: levels, XAUUSD: levels, NAS100: levels, BTCUSD: levels };
  const run = (direction, gate, trade) => l2l.simulateModel({
    model: 'challenger',
    gate,
    assessments: new Map([['2026-10-05', { direction, trade }]]),
    eligibleDates: ['2026-10-05'],
    levelsByLane,
    points,
    barsFor: () => tape
  });
  const bearish = run('BEARISH', 'directional', true);
  const directLong = bidAsk.simulateReclaimsBidAsk({
    session, tape, levels, point: 0.01, rule: 'documented_reclaim_5r', arming: 'first_per_pair', direction: 'long'
  });
  assert.ok(directLong.events.length > 0, 'the fixture arms at least one reclaim');
  assert.deepEqual(
    bearish.rules.documented_reclaim_5r.markets.EURUSD.paths.map(path => [path.direction, path.line, path.outcome, path.r_gross, path.exit_at_utc]),
    directLong.paths.map(path => [path.direction, path.line, path.outcome, path.r_gross, path.exit_at_utc]),
    'the BEARISH call must run the long side exactly as the rule does'
  );
  const bullish = run('BULLISH', 'directional', true);
  const directShort = bidAsk.simulateReclaimsBidAsk({
    session, tape, levels, point: 0.01, rule: 'documented_reclaim_5r', arming: 'first_per_pair', direction: 'short'
  });
  assert.equal(bullish.rules.documented_reclaim_5r.markets.EURUSD.orders, directShort.paths.length);
  assert.ok(bullish.rules.documented_reclaim_5r.markets.EURUSD.paths.every(path => path.direction === 'short'));

  const gated = run('BEARISH', 'trade', false);
  assert.equal(gated.rules.documented_reclaim_5r.pooled.orders, 0);
  assert.equal(gated.rules.documented_reclaim_5r.skipped.trade_gated, 4);
  const noCall = run('NO_CALL', 'directional', false);
  assert.equal(noCall.rules.documented_reclaim_5r.pooled.orders, 0);
  assert.equal(noCall.rules.documented_reclaim_5r.skipped.no_direction, 4);
});

test('the engine-compatible export carries both models per morning and the real ladder overlap', () => {
  const { validated } = chainRun();
  const exportDoc = exporter.buildExport({
    selectionRecord: selection,
    run: { assessment: validated.assessment, model: validated.model },
    selectionSha256: 'a'.repeat(64),
    runSha256: 'b'.repeat(64),
    phase22,
    adjudication: challenger.verifyAdjudication(root)
  });
  assert.equal(exportDoc.schema_version, exporter.SCHEMA);
  assert.equal(exportDoc.per_session.length, 64);
  const row = exportDoc.per_session[0];
  for (const key of ['date', 'outcome', 'direction', 'band', 'net_score', 'failed_checks', 'usable_signals', 'usable_families', 'gate', 'gate_value', 'calendar_staged', 'trade']) {
    assert.ok(key in row, `the engine side of the export carries no ${key}`);
  }
  assert.ok(row.challenger && typeof row.challenger.direction === 'string');
  assert.equal('conviction' in row.challenger, false);
  assert.equal(row.challenger.band, validated.assessment[0].conviction);
  assert.deepEqual(exportDoc.l2l.overlap_sessions.map(entry => entry.date).sort(), ['2026-10-05', '2026-11-06']);
  assert.equal(exportDoc.l2l.eligible_count, 41);
  assert.deepEqual(exportDoc.summary.challenger_directions, { BULLISH: 32, BEARISH: 16, NO_CALL: 16 });
  assert.equal(exportDoc.summary.challenger_trades, 48);
  assert.equal(exportDoc.summary.engine_trades, selection.rows.filter(item => item.engine.trade).length);
  // The compare node's output is accepted as the run file too.
  const fromCompare = exporter.assessmentFromRun(chainRun().compared);
  assert.equal(fromCompare.length, 64);
  assert.equal(fromCompare[0].direction, validated.assessment[0].direction);
  const challengerMap = l2l.assessmentMapOf({ exportDoc, model: 'challenger' });
  assert.equal(challengerMap.get(row.date).direction, row.challenger.direction);
  assert.equal(challengerMap.get(row.date).trade, row.challenger.trade);
});
