'use strict';

// Build the 23-row units-and-operand table the U10 contract asks for, and the draft v2 rulebook that carries it.
//
//   node scripts/build_usd_l1_units_and_operands.js [--check]
//
// Every cell is derived, never retyped: the unit, operand depth, source and declared lag come from the
// unratified proposal; the calculation is that input's own transform from the proposal (or "read directly");
// the required history is the proposal's operand depth joined to the v1 rulebook's age profile for that input;
// the timing category is the retrieval artefact's own availability strength for that key; and the research
// reference is the v1 rows that consume the input, with whether the adjudication registered them.
//
// The outputs carry `status: FOR_REVIEW_NOT_RATIFIED` / `DRAFT_UNAPPROVED_NOT_FROZEN`. Nothing here is consumed
// by the engine, and the v1 rulebook and decision file are read, never written.

const fs = require('node:fs');
const path = require('node:path');

const { SPECIFICATIONS, CORRECTIONS } = require('../lib/layer1_backtesting/units_and_operands_v2');

const ROOT = path.resolve(__dirname, '..');
const PROPOSAL = path.join(ROOT, 'data/usd-layer1-inputs/model-candidate-v2-proposal.json');
const RULEBOOK_V1 = path.join(ROOT, 'config/usd_l1_factor_rulebook_v1.json');
const RETRIEVAL = path.join(ROOT, 'data/usd-layer1-backtester/input-retrieval-v1.json');
const ADJUDICATION = path.join(ROOT, 'data/research/usd-session/final-adjudication-manifest.json');
const REVIEW_OUT = path.join(ROOT, 'data/usd-layer1-inputs/units-and-operands-v2-review.json');
const DRAFT_OUT = path.join(ROOT, 'config/usd_l1_factor_rulebook_v2_draft.json');
const DOC_OUT = path.join(ROOT, 'docs/research/usd-session/v2/UNITS_AND_OPERANDS_REVIEW_20261205.md');

const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

function retrievalByKey(retrieval) {
  // The 23-input book is the candidate (challenger) model. Its own nine-key retrieval record is the one that
  // speaks for these inputs; only when a key is absent there does the control model's record get consulted.
  const order = ['challenger', 'challenger_v1', 'current'];
  const models = retrieval.models || {};
  const names = [...order.filter((name) => models[name]), ...Object.keys(models).filter((name) => !order.includes(name))];
  const map = {};
  for (const name of names) {
    for (const key of models[name].keys || []) {
      if (!map[key.key]) map[key.key] = { strength: key.availability_strength || null, model: name };
    }
  }
  return map;
}

function timingFor(key, byKey) {
  const measured = byKey[key];
  if (!measured || !measured.strength) {
    return {
      category: 'not_measured_in_retrieval',
      values_verified: 0,
      values_declared_only: 0,
      measured_in: null,
      note: "the retrieval artefact measures the nine declared H1 inputs; this input's publication clock has not been measured there, so no value of it may be called verified"
    };
  }
  const verified = measured.strength.publication_clock_verified || 0;
  const declared = measured.strength.publication_clock_declared || 0;
  return {
    category: verified > 0 && declared === 0 ? 'verified' : verified > 0 ? 'mixed' : 'declared_only',
    values_verified: verified,
    values_declared_only: declared,
    measured_in: measured.model,
    note:
      declared > 0
        ? 'a declared publication lag places the value before the cutoff; that is not the same as a verified publication instant'
        : 'the publication instant is verified for this source in the retrieval artefact'
  };
}


function build() {
  const proposal = read(PROPOSAL);
  const rulebook = read(RULEBOOK_V1);
  const retrieval = read(RETRIEVAL);
  const adjudication = read(ADJUDICATION);
  const registered = new Set((adjudication.registered_inputs || []).map((row) => row.factor_id).filter(Boolean));
  const byKey = retrievalByKey(retrieval);
  const rowsById = rulebook.rows || [];

  if ((proposal.inputs || []).length !== 23) {
    throw new Error(`the proposal carries ${(proposal.inputs || []).length} inputs; the U10 table is defined over 23`);
  }

  const rows = proposal.inputs.map((input) => {
    const profile = rulebook.age_profiles[rulebook.input_ages[input.key]];
    if (!profile) throw new Error(`${input.key} names no age profile in rulebook v1`);
    const specification = SPECIFICATIONS[input.key];
    if (!specification) throw new Error(`${input.key} has no corrected sampling specification`);
    const consumers = rowsById.filter((row) => (row.inputs || []).includes(input.key)).map((row) => row.id);
    if (!consumers.length) throw new Error(`${input.key} is consumed by no rulebook v1 row`);
    return {
      key: input.key,
      unit: input.unit,
      operand_depth: { kind: input.operand_depth.kind, count: input.operand_depth.count },
      specification,
      calculation: input.transform || 'read directly, no transform',
      required_history: {
        age_profile: rulebook.input_ages[input.key],
        max_age_business_days: profile.max_age_business_days,
        lookback: `${input.operand_depth.count} ${input.operand_depth.kind}`,
        first_usable: profile.first_usable,
        carried_unchanged: profile.carried_unchanged
      },
      source: input.source,
      declared_lag_business_days: input.declared_lag_business_days,
      timing: timingFor(input.key, byKey),
      research: {
        rulebook_rows: consumers,
        adjudication_registered: consumers.some((id) => registered.has(id)),
        rulebook_v1_declares: `${rulebook.version} ${rulebook.status}`
      },
      proposal_status: proposal.status
    };
  });

  // The corrections are declared, not inferred, and each one is checked against the proposal it corrects: a
  // correction whose stated depth no longer matches the proposal is a stale correction and stops the build.
  const depth = (operand) => ({
    kind: operand.kind,
    count: operand.count,
    ...(operand.legs ? { legs: operand.legs } : {})
  });
  const corrections = CORRECTIONS.map((correction) => {
    const input = proposal.inputs.find((row) => row.key === correction.key);
    if (!input) throw new Error(`correction names ${correction.key}, which the proposal does not carry`);
    if (JSON.stringify(depth(input.operand_depth)) !== JSON.stringify(depth(correction.proposal_operand_depth))) {
      throw new Error(
        `correction for ${correction.key} states depth ${JSON.stringify(correction.proposal_operand_depth)} but the proposal says ${JSON.stringify(input.operand_depth)}`
      );
    }
    const specification = SPECIFICATIONS[correction.key];
    if (!specification) throw new Error(`correction names ${correction.key}, which has no specification`);
    return {
      key: correction.key,
      unit: input.unit,
      proposal_operand_depth: depth(input.operand_depth),
      corrected_observations: specification.observations,
      sampling: specification.sampling,
      corrected: correction.corrected,
      reason: correction.reason
    };
  });

  const review = {
    schema_version: 'usd-l1-units-and-operands-v2-review',
    label:
      'The 23 inputs the 25-factor book reads, one row each: unit, the sampling the transform actually consumes, the corrected operand count, the exact formula, the calendar the observations are aligned on, the history it needs, the publication-clock category of its values, and the rulebook rows and adjudication that ask for it. A review copy of the U10 contract for ratification. Research only.',
    research_only: true,
    status: 'FOR_REVIEW_NOT_RATIFIED',
    as_of: proposal.as_of,
    built_from: {
      proposal: 'data/usd-layer1-inputs/model-candidate-v2-proposal.json',
      rulebook_v1: 'config/usd_l1_factor_rulebook_v1.json',
      retrieval: 'data/usd-layer1-backtester/input-retrieval-v1.json',
      adjudication: 'data/research/usd-session/final-adjudication-manifest.json'
    },
    counts: {
      inputs: rows.length,
      factors: (proposal.factors || []).length,
      units_distinct: new Set(rows.map((row) => row.unit)).size,
      timing: rows.reduce((tally, row) => ({ ...tally, [row.timing.category]: (tally[row.timing.category] || 0) + 1 }), {}),
      sampling: rows.reduce((tally, row) => ({ ...tally, [row.specification.sampling]: (tally[row.specification.sampling] || 0) + 1 }), {}),
      observations_corrected: corrections.length
    },
    corrections: {
      label:
        'Every row where the operand the transform actually consumes is not the depth the proposal states, with the reason. The corrected operand is the one this table is reviewed against.',
      basis: 'lib/layer1_backtesting/units_and_operands_v2.js#CORRECTIONS',
      rows: corrections
    },
    what_it_does_not_establish: [
      'that any unit or operand depth is ratified: the table is the review copy of an unratified proposal',
      'that a value is verified merely because a declared lag places it before the cutoff: the timing column keeps the two apart per input',
      "that a factor's sign is validated at this horizon: every sign is a mechanism or a structural identity, never a measured edge",
      'that the seven corrected operands were measured against a stored record: they are read off the source each transform names and the arithmetic it consumes, not off a scored session',
      'that a formula stated here is implemented anywhere: no consumer reads this table yet, so the table is a specification awaiting ratification rather than a description of running code'
    ],
    inputs: rows
  };

  const draft = {
    version: 'usd-l1-factor-rulebook-v2.0.0-draft',
    status: 'DRAFT_UNAPPROVED_NOT_FROZEN',
    research_only: true,
    engine_consumable: false,
    why_not_consumable:
      'a draft cannot be read by the engine: the engine and the n8n shadow run read usd-l1-factor-rulebook-v1.0.0, and this file exists so the 23 units and operand depths can be reviewed before any decision rule depends on them',
    frozen_on: null,
    drafted_on: proposal.as_of,
    title: 'USD Layer 1 factor rulebook, version 2 draft (unapproved)',
    supersedes: { intended: 'usd-l1-factor-rulebook-v1.0.0', not_yet_ratified: true },
    scope:
      'Version 1 declares twenty-five rows but no unit and no operand depth for the inputs those rows read (contract U10). This draft adds the 23-row table, corrects seven operand depths whose stated count did not match the object the transform consumes, keeps every v1 row unchanged, and inherits the decision arithmetic rather than restating it. It is a draft for ratification: nothing in it is approved, frozen or consumed.',
    cutoff: rulebook.cutoff,
    decision_rules: rulebook.decision_rules,
    adjudication: rulebook.adjudication,
    age_profiles: rulebook.age_profiles,
    input_ages: rulebook.input_ages,
    inputs: rows,
    corrections,
    rows: rulebook.rows,
    combination: proposal.combination,
    no_call: proposal.no_call,
    missing_data: proposal.missing_data,
    thresholds: proposal.thresholds,
    decisions: proposal.decisions,
    ratification: {
      status: 'PENDING',
      ratifies: ['D-1 the 25-factor book as the intended model', 'D-2 these 23 units and operand depths'],
      open_decisions: (proposal.decisions || []).map((decision) => ({ id: decision.id, recommendation: decision.recommendation })),
      how_to_ratify: 'the owner accepts or rejects D-1 and D-2; until then this file stays a draft and no accuracy figure is published'
    },
    not_claimed: proposal.not_claimed
  };

  return { review, draft };
}

function renderDoc(review) {
  const cell = (value) => String(value).replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
  const plural = (word, count) => {
    const singular = String(word).replace(/s$/, '');
    return Number(count) === 1 ? singular : `${singular}s`;
  };
  const lines = [
    '# The 23 inputs, their units, sampling and operands: the review copy of U10',
    '',
    `${review.as_of} · research only · \`${review.status}\` · generated from the proposal, rulebook v1 and the retrieval artefact`,
    '',
    'Version 1 of the rulebook declares twenty-five rows and names the inputs they read, but no unit and no operand',
    'depth for any input (contract U10). This is the table that closes that gap for review. Every cell is derived,',
    'not retyped: the unit, source and declared lag come from the unratified proposal; the sampling, the operand the',
    'transform actually consumes, the formula, the alignment calendar and the required history come from',
    '`lib/layer1_backtesting/units_and_operands_v2.js`; the timing category is the retrieval artefact\'s own',
    'availability strength; and the research reference is the v1 rows that ask for the input.',
    '',
    '**Operand counts are corrected, not copied.** A count is meaningless without the sampling it counts. The proposal',
    'writes seven operands against a cached H1 tape as though one observation were one day, leaves a ratio window',
    'undefined, denominates a range in pips without a pip size, and states a spread depth in observations of two series',
    'that print on different national calendars. Each of the seven is corrected here, and every correction is printed',
    'in the corrections table below with its reason, so the proposal and this table can be read against each other.',
    '',
    '**Reading the timing column.** `verified` means the publication instant itself is verified for that source.',
    '`declared_only` means only a declared lag places the value before the cutoff: it may be used for reconstruction,',
    'and it may never be described as verified. `not_measured_in_retrieval` means the artefact measures the nine',
    'declared H1 inputs only, so this input\'s clock has not been measured at all.',
    '',
    '| # | Input | Unit | Sampling | Operand depth (proposal) | Corrected operand | Formula | Alignment | Required history | Timing | Research |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |'
  ];
  const corrected = new Set(review.corrections.rows.map((row) => row.key));
  review.inputs.forEach((input, index) => {
    const timing =
      input.timing.category === 'not_measured_in_retrieval'
        ? 'not measured in retrieval'
        : `${input.timing.category} (${input.timing.values_verified} verified / ${input.timing.values_declared_only} declared)`;
    const research = `${input.research.rulebook_rows.join(', ')}${input.research.adjudication_registered ? ' (adjudication registered)' : ''}`;
    const spec = input.specification;
    const base =
      spec.sampling === 'daily_business_day' ? 'business-day print' : spec.sampling === 'session_close' ? 'session close' : 'H1 bar';
    const operandUnit = plural(base, spec.observations);
    const statedDepth = `${input.operand_depth.count} ${plural(input.operand_depth.kind, input.operand_depth.count)}`;
    lines.push(
      `| ${index + 1} | \`${input.key}\`${corrected.has(input.key) ? ' †' : ''} | ${cell(input.unit)} | ${cell(spec.sampling)} | ${statedDepth} | ${spec.observations} ${operandUnit} | ${cell(spec.formula)} | ${cell(spec.alignment)} | ${cell(spec.history.text)}; ${cell(input.required_history.age_profile)}, max ${input.required_history.max_age_business_days} ${plural('business days', input.required_history.max_age_business_days)} | ${timing} | ${cell(research)} |`
    );
  });
  lines.push(
    '',
    `**Counts.** ${review.counts.inputs} inputs, ${review.counts.factors} factors, ${review.counts.units_distinct} distinct units.`,
    `Timing: ${Object.entries(review.counts.timing).map(([key, value]) => `${key} ${value}`).join(', ')}.`,
    `Sampling: ${Object.entries(review.counts.sampling).map(([key, value]) => `${key} ${value}`).join(', ')}.`,
    `Operands corrected: ${review.counts.observations_corrected}. † marks a corrected row.`,
    '',
    '## The corrected operands',
    '',
    'A count is only as good as the unit it counts. Each row below states an operand the proposal counts differently,',
    'the operand the transform actually consumes, and why the two differ.',
    '',
    '| Input | Unit | Proposal depth | Corrected operand | Why |',
    '| --- | --- | --- | --- | --- |'
  );
  for (const row of review.corrections.rows) {
    const legs = row.proposal_operand_depth.legs ? ` across ${row.proposal_operand_depth.legs} legs` : '';
    lines.push(
      `| \`${row.key}\` | ${cell(row.unit)} | ${row.proposal_operand_depth.count} ${plural(row.proposal_operand_depth.kind, row.proposal_operand_depth.count)}${legs} | ${cell(row.corrected)} | ${cell(row.reason)} |`
    );
  }
  lines.push(
    '',
    '## What this table does not establish',
    ''
  );
  for (const line of review.what_it_does_not_establish) lines.push(`- ${line}`);
  lines.push(
    '',
    '## Where each cell comes from',
    ''
  );
  for (const [name, file] of Object.entries(review.built_from)) lines.push(`- ${name}: \`${file}\``);
  lines.push(
    '',
    'Rebuild and check: `node scripts/build_usd_l1_units_and_operands.js [--check]`. The draft rulebook that carries this',
    'table is `config/usd_l1_factor_rulebook_v2_draft.json`; it is marked `DRAFT_UNAPPROVED_NOT_FROZEN` and',
    '`engine_consumable: false`, and the engine keeps reading `config/usd_l1_factor_rulebook_v1.json`.',
    ''
  );
  return lines.join('\n');
}

function writeOrCompare(file, text, check, result) {
  const exists = fs.existsSync(file);
  const current = exists ? fs.readFileSync(file, 'utf8') : null;
  if (current === text) {
    result.unchanged.push(path.relative(ROOT, file).replace(/\\/g, '/'));
    return;
  }
  if (check) {
    result.drift.push(path.relative(ROOT, file).replace(/\\/g, '/'));
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, 'utf8');
  result.written.push(path.relative(ROOT, file).replace(/\\/g, '/'));
}

function main() {
  const check = process.argv.includes('--check');
  const { review, draft } = build();
  const result = { written: [], unchanged: [], drift: [] };
  writeOrCompare(REVIEW_OUT, JSON.stringify(review, null, 2) + '\n', check, result);
  writeOrCompare(DRAFT_OUT, JSON.stringify(draft, null, 2) + '\n', check, result);
  writeOrCompare(DOC_OUT, renderDoc(review), check, result);

  for (const file of result.written) process.stdout.write(`wrote ${file}\n`);
  for (const file of result.unchanged) process.stdout.write(`unchanged ${file}\n`);
  if (result.drift.length) {
    for (const file of result.drift) process.stderr.write(`drift: ${file} is not what the inputs produce\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(
    `${review.counts.inputs} inputs, ${review.counts.factors} factors, ${review.counts.units_distinct} units; ` +
      `timing ${Object.entries(review.counts.timing).map(([key, value]) => `${key} ${value}`).join(', ')}\n`
  );
}

if (require.main === module) main();

module.exports = { build, renderDoc, timingFor, retrievalByKey };
