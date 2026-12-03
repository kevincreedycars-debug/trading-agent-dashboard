'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { checkAssignment, discoverAssignments } = require('../lib/data_gatherer_package');
const {
  allSessionStatusCombinations,
  createSessionStatus
} = require('../lib/data_gatherer_session_status');

const root = path.resolve(__dirname, '..');

function committedAssignment() {
  const dirs = discoverAssignments(root);
  assert.ok(dirs.length > 0, 'at least one assignment package must exist');
  return dirs[0];
}

function assignmentByVersion(version) {
  const dir = discoverAssignments(root).find(item => path.basename(item) === version);
  assert.ok(dir, `assignment ${version} must exist`);
  return dir;
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function copyAssignment(version = null) {
  const source = version ? assignmentByVersion(version) : committedAssignment();
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'data-gatherer-'));
  const target = path.join(parent, path.basename(source));
  fs.cpSync(source, target, { recursive: true });
  return target;
}

function editJson(file, mutate) {
  const value = JSON.parse(fs.readFileSync(file, 'utf8'));
  mutate(value);
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
}

test('the committed assignment package validates', () => {
  const result = checkAssignment(committedAssignment());
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);
  assert.equal(result.summary.gate, 'AWAITING_ASTRA_REVIEW');
  assert.ok(result.summary.chains > 0);
  assert.ok(result.summary.requirements >= result.summary.chains);
});

test('a review-gated assignment cannot authorise bulk collection', () => {
  const dir = copyAssignment();
  editJson(path.join(dir, 'assignment.config.json'), config => {
    config.gate.bulk_collection_authorised = true;
  });
  const result = checkAssignment(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('bulk_collection_authorised')));
});

test('an unresolved requirement may not carry a value', () => {
  const dir = copyAssignment();
  editJson(path.join(dir, 'requirements.register.json'), register => {
    const target = register.requirements.find(item => item.status === 'UNRESOLVED');
    assert.ok(target, 'fixture needs an UNRESOLVED requirement');
    target.value = 42;
  });
  const result = checkAssignment(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('UNRESOLVED but carries a value')));
});

test('every chain must have a requirement', () => {
  const dir = copyAssignment();
  editJson(path.join(dir, 'requirements.register.json'), register => {
    const chainId = register.chains[0].id;
    register.requirements = register.requirements.filter(
      item => !(item.chains || []).includes(chainId)
    );
  });
  const result = checkAssignment(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('has no requirement')));
});

test('a fixed range period must carry both dates', () => {
  const dir = copyAssignment();
  editJson(path.join(dir, 'assignment.config.json'), config => {
    config.period.mode = 'FIXED_RANGE';
    config.period.start = null;
    config.period.end = null;
  });
  const result = checkAssignment(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('FIXED_RANGE requires ISO start and end')));
});
test('v0.1.1 applies the review and passes the same validator', () => {
  const dir = assignmentByVersion('v0.1.1');
  const result = checkAssignment(dir);
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);
  assert.equal(result.summary.gate, 'ASTRA_CONFIRMED');
  assert.equal(result.summary.requirements, 62);
  assert.equal(result.summary.questions, 13);
  assert.equal(result.summary.ambiguities, 16);
  assert.equal(result.summary.resolution.outcome, 'ACCEPT_WITH_CORRECTIONS');
  assert.equal(result.summary.resolution.requirements, 62);
  assert.equal(result.summary.resolution.questions, 13);
  assert.equal(result.summary.resolution.ambiguities, 16);
});

test('v0.1.1 encodes the corrected cohort, period and source state', () => {
  const dir = assignmentByVersion('v0.1.1');
  const config = JSON.parse(fs.readFileSync(path.join(dir, 'assignment.config.json'), 'utf8'));
  assert.equal(config.cohort_type, 'RETROSPECTIVE_RECONSTRUCTION');
  assert.equal(config.period.mode, 'REQUESTED_RANGE_PENDING_CONFIRMATION');
  assert.equal(config.period.start, null);
  assert.equal(config.period.end, null);
  assert.equal(config.period.achieved_coverage.measured, false);
  assert.equal(config.sources.status, 'PROPOSED_PENDING_SAMPLE_VERIFICATION');
  assert.equal(config.sources.plan_version, null);
  assert.equal(config.sources.approval_claimed, false);
  assert.equal(config.gate.bulk_collection_authorised, false);
  assert.equal(config.gate.source_plan_finalisation_authorised, false);
  assert.equal(config.gate.source_confirmation_required_before_collection, true);
  assert.equal(config.session_retention.retain_every_requested_session, true);
  assert.equal(config.session_retention.delete_on_unknown_or_failure, false);
  assert.equal(config.session_retention.block_on_unknown_or_failure, false);
  assert.equal(config.session_retention.status_enum, undefined);
  assert.equal(config.session_retention.session_status.independent, true);
  assert.equal(config.session_retention.session_status.no_field_may_imply_another, true);
  assert.equal(config.review.source_approval, false);
  assert.ok(config.review.confirmation_scope.does_not_confirm.includes('SOURCE_PLAN'));
  assert.equal(config.sources.evidence_file, '06_SOURCE_ACCESS_EVIDENCE.md');
  assert.equal(config.sources.access_evidence.official_dxy_cash, 'ABSENT');
  assert.equal(config.sources.access_evidence.public_macro_fred_alfred_treasury, 'PRESENT');
  assert.equal(
    config.sources.access_evidence.historical_consensus_route,
    'TRADING_ECONOMICS_POINT_IN_TIME_DOCUMENTED_PENDING_WRITTEN_CONFIRMATION'
  );
  assert.equal(
    config.sources.access_evidence.schedule_vintages_detail,
    'PARTIAL_DATED_CAPTURES_AND_OFFICIAL_RELEASES_BLS_2013_RESCHEDULE'
  );
  assert.equal(
    config.sources.access_evidence.ice_bofa_history,
    'FRED_OBSERVATION_START_2023_12_01_DIRECT_ICE_LICENCE_REQUIRED'
  );
  assert.equal(config.licence_policy.use_lanes.public_raw_redistribution, 'UNRESOLVED_PER_SOURCE');
  assert.equal(config.licence_policy.public_raw_redistribution_required_for_private_collection, false);
  assert.equal(config.adapter_readiness.model_coefficients_are_not_a_universal_collection_blocker, true);
});

test('v0.1.1 follow-up evidence keeps routes, rights and source approval separate', () => {
  const dir = assignmentByVersion('v0.1.1');
  const samplePath = name => path.join(dir, 'acquisition', 'samples', name);
  const readJson = name => JSON.parse(fs.readFileSync(samplePath(name), 'utf8'));

  const consensus = readJson('trading-economics-point-in-time-evidence.json');
  assert.equal(consensus.status, 'CANDIDATE_PENDING_WRITTEN_CONFIRMATION_AND_SAMPLE');
  assert.equal(consensus.account_or_trial_created, false);
  assert.equal(consensus.purchase_authorised, false);
  assert.ok(consensus.can_it_supply.as_of_timestamp_for_consensus.includes('NOT_EXPOSED'));

  const ice = readJson('ice-dxy-acquisition-options.json');
  assert.equal(ice.enquiry_sent, false);
  assert.equal(ice.purchase_authorised, false);
  assert.equal(ice.sample_requirements.sessions, 10);
  assert.ok(ice.sample_requirements.must_not_substitute.includes('DX futures settlement'));

  const catalogue = readJson('ice-index-catalogue-dxy-row.json');
  assert.equal(catalogue.extract.row.index_ticker, 'NYICDX');
  assert.equal(catalogue.extract.row.index_name, 'ICE US Dollar Index');

  const calendars = readJson('calendar-vintage-evidence.json');
  assert.equal(calendars.bls_reschedule_example.pre_change_capture.page_last_modified, 'July 31, 2013');
  assert.equal(calendars.bls_reschedule_example.post_change_capture.page_last_modified, 'October 17, 2013');
  assert.ok(calendars.evidence_classification.not_interchangeable.includes('does not prove'));

  const rights = readJson('rights-lane-matrix.json');
  assert.equal(rights.policy.public_raw_redistribution_is_not_a_prerequisite_for_private_collection, true);
  assert.equal(rights.sources.ice_dxy_cash.storage_in_supabase, 'LICENCE_REQUIRED');
  assert.equal(rights.sources.ice_bofa_hy_oas.public_raw_redistribution, 'PROHIBITED_WITHOUT_ICE_PERMISSION');

  const followup = readJson('source-checklist-followup.json');
  assert.equal(followup.german_2y.status, 'PUBLIC_SERIES_AND_SAMPLE_PRESENT_CONVENTION_DECISION_OPEN');
  assert.equal(followup.gold.status, 'IBA_LICENCE_REQUIRED_OR_ALTERNATIVE_INSTRUMENT_DECISION');
  assert.equal(followup.qqq.interchangeability, 'QQQ, Nasdaq-100 and NQ futures are not interchangeable.');
  assert.ok(followup.ism.release_clock.manufacturing.includes('10:00 a.m. EST'));

  const bundesbank = readJson('bundesbank-german-2y-sample.json');
  assert.equal(bundesbank.source.series_key, 'BBSIS.D.I.ZST.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A');
  assert.equal(bundesbank.observations[0].value, 2.40);
  assert.equal(bundesbank.observations[4].value, null);
  assert.equal(bundesbank.observations[4].flags, 'No value available');

  const vintage = readJson('fred-alfred-vintage-availability-sample.json');
  const bofa = vintage.series.find(item => item.id === 'BAMLH0A0HYM2');
  assert.equal(bofa.observation_start, '2023-12-01');
  assert.equal(bofa.vintage_count, 784);
});

test('v0.1.1 resolves every register entry with a known attribution', () => {
  const dir = assignmentByVersion('v0.1.1');
  const register = JSON.parse(fs.readFileSync(path.join(dir, 'requirements.register.json'), 'utf8'));
  const review = register.review_resolution;
  const attributions = new Set([
    'ADJUDICATOR', 'OWNER_INSTRUCTION', 'PROPOSED_IMPLEMENTATION_DECISION'
  ]);
  assert.equal(review.outcome, 'ACCEPT_WITH_CORRECTIONS');
  for (const [id, entry] of Object.entries(review.requirements)) {
    assert.ok(attributions.has(entry.attribution), `requirement ${id} attribution`);
    assert.ok(entry.summary.length >= 10, `requirement ${id} summary`);
  }
  for (const [id, entry] of Object.entries(review.questions)) {
    assert.ok(attributions.has(entry.attribution), `question ${id} attribution`);
  }
  for (const [id, entry] of Object.entries(review.ambiguities)) {
    assert.ok(attributions.has(entry.attribution), `ambiguity ${id} attribution`);
  }
  assert.equal(Object.keys(review.requirements).length, register.requirements.length);
  assert.equal(Object.keys(review.questions).length, register.unresolved_questions.length);
  assert.equal(Object.keys(review.ambiguities).length, register.ambiguities.length);
});

test('all 36 session-status combinations are independent and valid', () => {
  const combinations = allSessionStatusCombinations();
  assert.equal(combinations.length, 36);
  for (const combination of combinations) {
    assert.doesNotThrow(() => createSessionStatus(combination));
  }
  const incompleteDirectionalScorable = createSessionStatus({
    input_completeness: 'INCOMPLETE',
    input_verification: 'UNVERIFIED',
    decision_status: 'DIRECTIONAL_CALL',
    label_availability: 'SCORABLE'
  });
  assert.equal(incompleteDirectionalScorable.input_completeness, 'INCOMPLETE');
  assert.equal(incompleteDirectionalScorable.decision_status, 'DIRECTIONAL_CALL');
  assert.equal(incompleteDirectionalScorable.label_availability, 'SCORABLE');

  const completeNoCallUnscorable = createSessionStatus({
    input_completeness: 'COMPLETE',
    input_verification: 'VERIFIED',
    decision_status: 'NO_CALL',
    label_availability: 'UNSCORABLE'
  });
  assert.equal(completeNoCallUnscorable.input_completeness, 'COMPLETE');
  assert.equal(completeNoCallUnscorable.decision_status, 'NO_CALL');
  assert.equal(completeNoCallUnscorable.label_availability, 'UNSCORABLE');
});

test('a combined session status enum fails validation', () => {
  const dir = copyAssignment('v0.1.1');
  editJson(path.join(dir, 'assignment.config.json'), config => {
    config.session_retention.status_enum = ['COMPLETE', 'INCOMPLETE_RETAINED', 'UNSCORABLE_LABEL', 'NO_CALL'];
  });
  const result = checkAssignment(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('single session status_enum')));
});

test('review acceptance may not claim source approval', () => {
  const dir = copyAssignment('v0.1.1');
  editJson(path.join(dir, 'assignment.config.json'), config => {
    config.review.source_approval = true;
  });
  const result = checkAssignment(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('source_approval false')));
});

test('review acceptance may not confirm open questions or proposed rules', () => {
  const dir = copyAssignment('v0.1.1');
  editJson(path.join(dir, 'assignment.config.json'), config => {
    config.review.confirmation_scope.confirms.push('OPEN_QUESTIONS');
    config.review.confirmation_scope.confirms.push('PROPOSED_OPERATIONAL_RULES');
  });
  const result = checkAssignment(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('may not include OPEN_QUESTIONS')));
  assert.ok(result.errors.some(error => error.includes('may not include PROPOSED_OPERATIONAL_RULES')));
});

test('an unknown session-status value fails validation', () => {
  const dir = copyAssignment('v0.1.1');
  editJson(path.join(dir, 'assignment.config.json'), config => {
    config.session_retention.session_status.examples[0].label_availability = 'MAYBE';
  });
  const result = checkAssignment(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('label_availability has unknown value')));
});

test('v0.1.0 is preserved byte for byte', () => {
  const dir = assignmentByVersion('v0.1.0');
  assert.equal(
    sha256(path.join(dir, 'requirements.register.json')),
    'ff4b78ecf51f3703774184e05ac53d5fa5a5f599c2e005b2ec5c042d58a52e3a'
  );
  assert.equal(
    sha256(path.join(dir, 'assignment.config.json')),
    '5fdbb3b0bafc22f6bf6ad652084e44dc24e7b69d507b5596273fe72899535a7c'
  );
  assert.equal(
    sha256(path.join(dir, '01_REQUIREMENTS_REVIEW_PACKAGE.md')),
    '127690b03735fe2034156361d874250fc4f64082053fae68713f20ad3afba906'
  );
});

test('a missing resolution entry fails validation', () => {
  const dir = copyAssignment('v0.1.1');
  editJson(path.join(dir, 'requirements.register.json'), register => {
    delete register.review_resolution.requirements[register.requirements[0].id];
  });
  const result = checkAssignment(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('review_resolution.requirements is missing')));
});

test('an unknown resolution attribution fails validation', () => {
  const dir = copyAssignment('v0.1.1');
  editJson(path.join(dir, 'requirements.register.json'), register => {
    register.review_resolution.requirements[register.requirements[0].id].attribution = 'SELF_APPROVED';
  });
  const result = checkAssignment(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('unknown attribution SELF_APPROVED')));
});

test('a requested-range period cannot carry selected bounds', () => {
  const dir = copyAssignment('v0.1.1');
  editJson(path.join(dir, 'assignment.config.json'), config => {
    config.period.start = '2024-01-01';
    config.period.end = '2026-10-12';
  });
  const result = checkAssignment(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('must leave start and end null')));
});

test('a requested-range period requires requested and achieved records', () => {
  const dir = copyAssignment('v0.1.1');
  editJson(path.join(dir, 'assignment.config.json'), config => {
    delete config.period.requested;
    delete config.period.achieved_coverage;
  });
  const result = checkAssignment(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('requires a requested period object')));
  assert.ok(result.errors.some(error => error.includes('requires an achieved_coverage object')));
});

test('a confirmed review cannot authorise collection while sources are unconfirmed', () => {
  const dir = copyAssignment('v0.1.1');
  editJson(path.join(dir, 'assignment.config.json'), config => {
    config.gate.bulk_collection_authorised = true;
    config.gate.source_plan_finalisation_authorised = true;
  });
  const result = checkAssignment(dir);
  assert.equal(result.ok, false);
  assert.equal(
    result.errors.filter(error => error.includes('until sources are CONFIRMED')).length,
    2
  );
});

test('v0.1.2 records the owner two-year scope and the first-slice boundary', () => {
  const dir = assignmentByVersion('v0.1.2');
  const result = checkAssignment(dir);
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);

  const config = JSON.parse(fs.readFileSync(path.join(dir, 'assignment.config.json'), 'utf8'));
  assert.equal(config.assignment_version, 'v0.1.2');
  assert.equal(config.period.mode, 'FIXED_RANGE');
  assert.equal(config.period.start, '2024-12-01');
  assert.equal(config.period.end, '2026-11-30');
  assert.equal(config.period.first_eligible_session, '2024-12-02');
  assert.equal(config.period.last_session, '2026-11-30');
  assert.equal(config.period.calendar_days, 730);
  assert.equal(config.period.session_starts, 521);
  assert.equal(config.period.requested.source, 'OWNER_INSTRUCTION_TWO_YEAR_SCOPE');
  assert.equal(config.sources.status, 'PROPOSED_PENDING_SAMPLE_VERIFICATION');
  assert.equal(config.sources.source_decisions_file, '07_SOURCE_DECISION_SHEET.md');
  assert.equal(
    config.sources.access_evidence.ice_bofa_history,
    'FRED_OBSERVATION_START_2023_12_01_COVERS_TWO_YEAR_PERIOD_PLUS_WARMUP_RIGHTS_OPEN'
  );
  assert.equal(config.first_slice.status, 'PLAN_AND_FIXTURES_ONLY');
  assert.equal(config.first_slice.deployment_authorised, false);
  assert.equal(config.first_slice.network_collection_authorised, false);
  assert.equal(config.first_slice.supabase_write_authorised, false);
  assert.equal(config.first_slice.passing_component_is_complete_dataset, false);
  assert.equal(config.first_slice.unresolved_dxy_blocks_component, false);
  assert.ok(fs.existsSync(path.join(dir, '07_SOURCE_DECISION_SHEET.md')));
  assert.ok(fs.existsSync(path.join(dir, '08_FIRST_SLICE_PLAN.md')));
  assert.ok(fs.existsSync(path.join(dir, 'first-slice', 'dgs2-session-package.fixture.json')));
});

test('a fixed session outside the two-year range fails validation', () => {
  const dir = copyAssignment('v0.1.2');
  editJson(path.join(dir, 'assignment.config.json'), config => {
    config.period.first_eligible_session = '2024-11-29';
  });
  const result = checkAssignment(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('first_eligible_session must sit inside')));
});

test('a first slice may not claim a complete dataset or authorise deployment', () => {
  const dir = copyAssignment('v0.1.2');
  editJson(path.join(dir, 'assignment.config.json'), config => {
    config.first_slice.passing_component_is_complete_dataset = true;
    config.first_slice.deployment_authorised = true;
  });
  const result = checkAssignment(dir);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('passing_component_is_complete_dataset must be false')));
  assert.ok(result.errors.some(error => error.includes('deployment_authorised must be false')));
});
