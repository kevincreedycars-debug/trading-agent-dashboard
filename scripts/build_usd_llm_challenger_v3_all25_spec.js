'use strict';

/**
 * The specification of the next paid Astra evaluation, prepared and NOT executed:
 *
 *   data/usd-layer1-inputs/usd-llm-challenger-v3-all25-evaluation-spec-v1.json
 *   (schema usd-l1-llm-challenger-v3-all25-evaluation-spec-v1)
 *
 * The one change it specifies against the cohort expansion is that the analyst must account explicitly for
 * every one of the rulebook's 25 factors on every morning: a `factor_views` object keyed by exactly the 25
 * rulebook factor ids, each carrying a stance allowed for that factor's role and a short note. A reply that
 * omits a factor, adds an unknown one or duplicates one is a validation failure and is not repaired.
 *
 * Everything the spec states is read from committed files: the frozen rulebook for the 25 ids, roles and
 * usability rules; the cohort report for the measured tokens and cost of execution 8310, from which the cost
 * band is computed; the cohort selection record for the 88 dates. Nothing is run: no workflow is built or
 * registered, no request is made and nothing is paid for.
 *
 *   node scripts/build_usd_llm_challenger_v3_all25_spec.js           # writes the file
 *   node scripts/build_usd_llm_challenger_v3_all25_spec.js --check   # rebuilds in memory, byte for byte
 *
 * Research only. A specification, not an approval, an edge, a position or an order.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const RULEBOOK_FILE = path.join(ROOT, 'config', 'usd_l1_factor_rulebook_v1.json');
const INPUTS = path.join(ROOT, 'data', 'usd-layer1-inputs');
const REPORT_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-report.json');
const SELECTION_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-selection.json');
const EXPORT_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-assessment-export.json');
const RESULTS_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-results-v1.json');
const PURCHASED_RESULTS_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-results-v1.json');
const OUT_FILE = path.join(INPUTS, 'usd-llm-challenger-v3-all25-evaluation-spec-v1.json');

const SCHEMA = 'usd-l1-llm-challenger-v3-all25-evaluation-spec-v1';
const PREPARED_ON = '2026-12-28';
const EXPERIMENT_ID = 'USD-LLM-ANALYSIS-CHALLENGER-V3-ALL25';
const MARKETS = ['DXY', 'EURUSD', 'XAUUSD', 'NAS100', 'BTCUSD'];

/** The one stance vocabulary a factor's role allows; every rulebook role must appear here. */
const STANCES_BY_ROLE = {
  direction: ['supports_usd_up', 'supports_usd_down', 'neutral', 'not_usable'],
  counted_elsewhere: ['reflected_in_counted_factor', 'not_usable'],
  excluded: ['excluded_by_rulebook', 'not_usable'],
  inactive: ['inactive_by_rulebook', 'not_usable'],
  event_missing: ['no_data_at_cutoff', 'not_usable'],
  calendar_window: ['clear', 'risk_inside_window', 'not_usable'],
  gate: ['usable', 'not_usable']
};

/** Output-token allowance per factor view: a stance value and a short note, measured against the paid run. */
const TOKENS_PER_FACTOR_VIEW = { low: 10, high: 22 };
const NOTE_WORDS = { min: 5, max: 25 };

function text(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function readText(file) {
  return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
}

function readJson(file) {
  return JSON.parse(readText(file));
}

function relative(file) {
  return path.relative(ROOT, file).replace(/\\/g, '/');
}

function provenanceOf(files) {
  const out = {};
  for (const [name, file] of Object.entries(files)) {
    if (!file || !fs.existsSync(file)) continue;
    const bytes = fs.readFileSync(file);
    out[name] = { path: relative(file), bytes: bytes.length, sha256: sha256(bytes) };
  }
  return out;
}

/** The 25 factor requirements in the frozen rulebook's own order, with the stances their role allows. */
function factorRequirementsOf(rulebook) {
  if (!rulebook || !Array.isArray(rulebook.rows) || rulebook.rows.length !== 25) {
    throw new Error('the frozen rulebook must carry its 25 factor rows');
  }
  const seen = new Set();
  const requirements = rulebook.rows.map(row => {
    if (!row || !row.id) throw new Error('a rulebook row carries no factor id');
    if (seen.has(row.id)) throw new Error(`the rulebook repeats factor id ${row.id}`);
    seen.add(row.id);
    const stances = STANCES_BY_ROLE[row.role];
    if (!stances) throw new Error(`the rulebook role ${row.role} of ${row.id} has no stance vocabulary`);
    return {
      factor_id: row.id,
      role: row.role,
      inputs: Array.isArray(row.inputs) ? row.inputs.slice() : [],
      applies_when: row.applies_when,
      usability: {
        becomes_usable: row.usability.becomes_usable,
        carried_unchanged: row.usability.carried_unchanged,
        expires: row.usability.expires
      },
      interactions: Array.isArray(row.interactions) ? row.interactions.slice() : [],
      stances: stances.slice(),
      required: true
    };
  });
  if (requirements.length !== 25) throw new Error(`the rulebook yields ${requirements.length} factor requirements, not 25`);
  for (const role of Object.keys(STANCES_BY_ROLE)) {
    if (!requirements.some(requirement => requirement.role === role)) {
      throw new Error(`the stance vocabulary names the role ${role} the rulebook does not use`);
    }
  }
  return requirements;
}

/**
 * The cost band for one 88-morning request, computed from the measured tokens and the published rates of
 * execution 8310: the input side is carried at its measured cost, the output side is the measured
 * per-morning tokens plus one factor view per rulebook factor per morning.
 */
function costBandOf(report, factorCount) {
  const run = report.run;
  const mornings = run.validation.sessions;
  if (mornings !== 88) throw new Error(`the measured run answered ${mornings} mornings, not 88`);
  const lines = run.cost.lines;
  const outputLine = lines.find(line => /output/i.test(line.item));
  if (!outputLine) throw new Error('the measured run records no output cost line');
  const inputCost = lines
    .filter(line => line !== outputLine)
    .reduce((sum, line) => sum + line.cost_usd, 0);
  const outputRate = outputLine.rate_per_million;
  const measuredOutputPerMorning = run.tokens.output_tokens / mornings;
  const outputTokens = {
    low: Math.round(mornings * (measuredOutputPerMorning + factorCount * TOKENS_PER_FACTOR_VIEW.low)),
    high: Math.round(mornings * (measuredOutputPerMorning + factorCount * TOKENS_PER_FACTOR_VIEW.high))
  };
  const usdOf = tokens => Math.round((inputCost + (tokens / 1e6) * outputRate) * 1e6) / 1e6;
  const totalUsd = { low: usdOf(outputTokens.low), high: usdOf(outputTokens.high) };
  const budget = Math.ceil(totalUsd.high * 20) / 20;
  const hardCap = Math.ceil((budget + 0.75) * 20) / 20;
  return {
    basis:
      'measured from execution 8310 (88 answers, one request): ' + run.tokens.input_tokens +
      ' input tokens and ' + run.tokens.output_tokens + ' output tokens, $' + run.cost.total_usd +
      ' at the published rates recorded in the cohort report; the input side is carried at its measured cost ' +
      'and the output side adds one factor view per factor per morning',
    measured: {
      execution_id: Number(run.execution.execution_id),
      sessions: mornings,
      input_tokens: run.tokens.input_tokens,
      output_tokens: run.tokens.output_tokens,
      output_tokens_per_morning: Math.round(measuredOutputPerMorning * 100) / 100,
      cost_usd: run.cost.total_usd,
      input_cost_usd: Math.round(inputCost * 1e6) / 1e6,
      output_rate_per_million_usd: outputRate
    },
    factor_views_per_morning: factorCount,
    tokens_per_factor_view: { low: TOKENS_PER_FACTOR_VIEW.low, high: TOKENS_PER_FACTOR_VIEW.high },
    output_tokens: outputTokens,
    total_usd: totalUsd,
    budget_usd: budget,
    hard_cap_usd: hardCap,
    note:
      'one request only, no retry: the reply is either accepted whole or the request is not repeated without a ' +
      'fresh go-ahead; a 40-morning half sample would roughly halve the whole figure and is kept as the cheaper ' +
      'alternative, not the proposal'
  };
}

/** The whole specification, assembled from the committed rulebook, cohort report and selection record. */
function documentOf(inputs) {
  const { rulebook, report, selection, provenance } = inputs;
  if (report.run.validation.sessions !== 88 || report.rows.length !== 88) {
    throw new Error('the measured cohort report is not the 88-morning run this spec is priced from');
  }
  if (report.run.model.model_id !== 'gpt-6.3-astra') {
    throw new Error(`the measured model is ${report.run.model.model_id}, not gpt-6.3-astra`);
  }
  const requirements = factorRequirementsOf(rulebook);
  const factorIds = requirements.map(requirement => requirement.factor_id);
  const dates = selection.request.sessions.map(session => session.date);
  if (dates.length !== 88) throw new Error(`the selection record carries ${dates.length} mornings, not 88`);
  const cost = costBandOf(report, factorIds.length);
  const roleCounts = {};
  for (const requirement of requirements) {
    roleCounts[requirement.role] = (roleCounts[requirement.role] || 0) + 1;
  }
  return {
    schema_version: SCHEMA,
    prepared_on: PREPARED_ON,
    research_only: true,
    status: 'PREPARED_NOT_RUN',
    executed: false,
    builder: 'scripts/build_usd_llm_challenger_v3_all25_spec.js [--check]',
    experiment: {
      id: EXPERIMENT_ID,
      title: 'USD LLM Analysis Challenger V3 \u2014 explicit 25-factor evaluation',
      name_status: 'the V3 label is a proposal; the owner names the evaluation before any workflow is built'
    },
    purpose:
      'a specification, not a run: the next paid gpt-6.3-astra evaluation over the same 88-morning balanced ' +
      'union, in which the analyst must account explicitly for every one of the rulebook\u2019s 25 factors on ' +
      'every morning, so each direction can be read against the factor views that produced it',
    authority:
      'research only: a specification awaiting the owner\u2019s go-ahead; no workflow is built or registered, no ' +
      'model is called, no cost is incurred and nothing outside this repository is written',
    relation_to_previous: {
      cohort_expansion_88: {
        results: provenance.results,
        export: provenance.export,
        rule: 'the same 88 dates, so the paid V2 answer and the engine answer already exist on every morning for comparison'
      },
      published_64: {
        results: provenance.purchased_results,
        rule: 'untouched; never merged with this evaluation'
      },
      arms_rule: 'separate arm: no figure is averaged, merged or read as one number across the arms'
    },
    provenance,
    request_plan: {
      provider: 'OpenAI',
      model_id: report.run.model.model_id,
      api: report.run.model.api,
      reasoning_effort: report.run.model.reasoning_effort,
      built_in_tools: 'disabled',
      requests: 1,
      retry: false,
      schedule: null,
      webhook: null,
      writes: null,
      trigger: 'one manual Execute click, only after the owner\u2019s go-ahead for this request',
      workflow: 'not built and not registered; this file authorises nothing'
    },
    sample: {
      mornings: 88,
      dates_source: 'data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-selection.json',
      dates_sha256: sha256(JSON.stringify(dates)),
      first_date: dates[0],
      last_date: dates[dates.length - 1],
      design: report.sample.design,
      exposure: report.sample.exposure,
      splits: report.sample.splits,
      cohorts: report.sample.cohorts
    },
    prompt_requirements: [
      'the whole 25-factor adjudication is supplied, as in the cohort expansion prompt, with every factor\u2019s role, usability rule and interaction',
      'the frozen 24-field morning payload is supplied for each morning: no factor value is computed from the answer and no candidate value is injected',
      'the rulebook\u2019s 25 factor ids are listed verbatim in the prompt under the exact keys the answer must use',
      'the stance vocabulary allowed for each factor\u2019s role is stated in the prompt, beside that factor',
      'no date, no engine answer, no outcome and no voting rule appears in the payload',
      'the requested reply is one JSON object: one entry per morning with its factor views'
    ],
    answer_contract: {
      per_morning_fields: ['session_id', 'direction', 'conviction', 'trade', 'factor_views'],
      direction: 'BULLISH, BEARISH or NO_CALL',
      conviction: '1 to 5, null on NO_CALL',
      trade: 'true or false, the analyst\u2019s own yes or no, read as given',
      factor_views:
        'an object whose keys are exactly the 25 rulebook factor ids: one view per factor, no missing factor, no ' +
        'unknown id, no duplicate',
      factor_view_fields: {
        stance: 'one value from the stance vocabulary allowed for that factor\u2019s role',
        note: `one sentence, ${NOTE_WORDS.min} to ${NOTE_WORDS.max} words, naming the value(s) read or the rulebook usability rule that withholds the factor`
      },
      stance_by_role: Object.fromEntries(
        Object.keys(STANCES_BY_ROLE).map(role => [role, STANCES_BY_ROLE[role].slice()])
      ),
      validation: [
        'every morning carries exactly one factor view for each of the 25 rulebook factor ids',
        'a missing factor, an unknown factor id or a duplicated factor id on any morning fails the whole reply',
        'a stance outside the vocabulary allowed for that factor\u2019s role on any morning fails the whole reply',
        'an empty note or a note that names no value and no usability rule fails the whole reply',
        'a reply is never repaired: a failed reply is recorded as failed and not re-requested without a fresh go-ahead'
      ]
    },
    factor_count: requirements.length,
    factor_roles: roleCounts,
    factor_requirements: requirements,
    scoring: {
      direction: 'identical to the cohort expansion: one polarity rule per market and the frozen flat band, hits over scored mornings, Wilson 95% lower bound',
      markets: MARKETS.slice(),
      factor_coverage: 'reported first: how many mornings carry all 25 factor views, which must be 88 of 88 for a valid reply',
      stance_tallies: 'per factor and per role, the count of each stance across the 88 mornings',
      not_usable_rate: 'per factor, the mornings answered not_usable, read beside that factor\u2019s rulebook usability rule',
      direction_alignment:
        'on direction-role factors, the share of counted stances that agree with the morning\u2019s own direction ' +
        '(supports_usd_up on BULLISH, supports_usd_down on BEARISH)',
      conviction_bands: 'the analyst\u2019s own 1 to 5 per band, as in the cohort expansion, not the engine\u2019s rulebook band',
      trade_approved_accuracy: 'hit rate on the mornings each arm answered trade, by market, as in the cohort expansion',
      comparability: 'read beside the published cohort expansion and engine figures; never merged into one number'
    },
    cost,
    gates: [
      'the owner\u2019s go-ahead for one paid request at the budget above, before anything is built',
      'a workflow built, prompt-checked and registered inactive, and the registration read back node for node',
      'one manual Execute click; no schedule, no webhook, no retry, no write',
      'a validation node that fails a missing, unknown, duplicated or out-of-vocabulary factor view and repairs nothing',
      'after the run: the capture read back, then the offline report, the page-ready results file and the Data Gatherer export as separate, later steps'
    ],
    not_authorised: [
      'no n8n workflow, credential, prompt build or model call is made by this specification',
      'no further spend of any kind; the band and cap above are a proposal pending the owner\u2019s go-ahead',
      'no change to the published 64-morning arm, the 88-morning cohort arm, the engine or the dashboard page'
    ],
    limits: [
      'a specification only: nothing here is measured, and the cost band is an estimate off one measured request',
      'the 88 mornings are the cohort expansion\u2019s own preselected union, not a fresh blind sample: 80 of the 88 have been seen by an Astra challenger before',
      'factor views are the analyst\u2019s own words, not measured factor weights, and they carry no entry, stop, target or R, so l2l stays null',
      'answer length is capped by the token band; a note that runs long would raise the output cost above the estimate'
    ],
    not_claimed: [
      'that this evaluation would establish an edge, approve a factor, a rule or a strategy, or license a position',
      'that 25 explicit factor views would improve accuracy over the 88-morning cohort answer: that is what it would test',
      'that any figure from a later run is comparable inside one number with the published arms'
    ]
  };
}

function main() {
  const check = process.argv.includes('--check');
  const rulebook = readJson(RULEBOOK_FILE);
  const report = readJson(REPORT_FILE);
  const selection = readJson(SELECTION_FILE);
  const provenance = provenanceOf({
    rulebook: RULEBOOK_FILE,
    report: REPORT_FILE,
    selection: SELECTION_FILE,
    export: EXPORT_FILE,
    results: RESULTS_FILE,
    purchased_results: PURCHASED_RESULTS_FILE
  });
  const output = text(documentOf({ rulebook, report, selection, provenance }));
  const file = {
    file: relative(OUT_FILE),
    bytes: Buffer.byteLength(output, 'utf8'),
    sha256: sha256(output)
  };
  if (check) {
    const current = fs.existsSync(OUT_FILE) ? fs.readFileSync(OUT_FILE, 'utf8').replace(/\r\n/g, '\n') : null;
    if (current !== output) {
      console.error(`${file.file} is stale against this build; rebuild it without --check`);
      process.exit(1);
    }
    console.log(JSON.stringify({ ok: true, files: [file] }, null, 2));
    return;
  }
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, output, 'utf8');
  console.log(JSON.stringify({ ok: true, generated: [file] }, null, 2));
}

if (require.main === module) main();

module.exports = {
  SCHEMA,
  PREPARED_ON,
  EXPERIMENT_ID,
  OUT_FILE,
  RULEBOOK_FILE,
  REPORT_FILE,
  SELECTION_FILE,
  EXPORT_FILE,
  RESULTS_FILE,
  PURCHASED_RESULTS_FILE,
  MARKETS,
  STANCES_BY_ROLE,
  TOKENS_PER_FACTOR_VIEW,
  factorRequirementsOf,
  costBandOf,
  documentOf
};

