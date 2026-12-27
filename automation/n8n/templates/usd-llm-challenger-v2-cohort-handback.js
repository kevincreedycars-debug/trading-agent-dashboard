// Node: "Hand back the answers". The last node of the cohort expansion workflow. It returns the validated answers
// of the one paid request and nothing else: no answer key, no scoring, no outcome, no write. The comparison with
// the engine and the five balanced cohorts is built offline from the execution capture by
// scripts/build_usd_llm_challenger_v2_cohort_report.js, so this workflow cannot print a verdict it has not earned.
const validated = $input.first().json;
const prepared = $('Prepare blinded prompt').first().json;
const pack = $('Load blinded sample').first().json;

if (!validated || !Array.isArray(validated.assessment)) {
  throw new Error('the handback needs the validated assessment of the cohort workflow');
}
if (validated.assessment.length !== prepared.prompt_stats.sessions) {
  throw new Error(
    'the validated assessment holds ' + validated.assessment.length + ' answers and the prompt carried ' +
    prepared.prompt_stats.sessions + ' mornings'
  );
}
const ids = validated.assessment.map(answer => answer.session_id).join(',');
if (ids !== prepared.session_ids.join(',')) {
  throw new Error('the answers are not in the order the prompt asked for: ' + ids);
}

return [{
  json: {
    experiment: {
      id: pack.experiment.id,
      sample: pack.experiment.sample,
      sessions: pack.experiment.sessions,
      seed: pack.experiment.seed,
      dataset_version: pack.experiment.dataset ? pack.experiment.dataset.version : null,
      seal_id: pack.experiment.dataset ? pack.experiment.dataset.seal_id : null
    },
    prompt_stats: prepared.prompt_stats,
    session_ids: prepared.session_ids,
    assessment: validated.assessment,
    validation: validated.validation,
    model: validated.model,
    note:
      'the answers of one paid request against the cohort expansion pack. No answer key is carried in this workflow; ' +
      'the comparison is built offline from this capture.'
  }
}];
