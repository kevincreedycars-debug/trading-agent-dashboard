// Node: "Prepare blinded prompt". Builds the one request the model receives for the 88-morning cohort expansion:
// the system prompt and the user prompt, both strings, carried to the OpenAI node as expressions. It reads the
// blinded pack the previous node loaded and selects fields by name, so anything the pack gains later (digests,
// the seed, the seal) never reaches the model unless it is listed here. The research adjudication is carried
// whole, because the point of the challenger is that the model reads the research itself rather than a rulebook
// or a summary. The morning count is read from the pack, so one template serves any sample size up to S98.
const pack = $input.first().json;
if (!pack || pack.schema !== 'usd-l1-llm-challenger-v2-blinded-pack') {
  throw new Error('Prepare blinded prompt needs the V2 blinded pack, got ' + (pack && pack.schema));
}
if (!pack.experiment || pack.experiment.sample !== 'cohort-expansion') {
  throw new Error('Prepare blinded prompt needs the cohort expansion pack, got sample ' + (pack.experiment && pack.experiment.sample));
}

// Tripwire on the pack, not the only guard: the pack was validated when it was built, and this refuses to hand
// the model anything that looks redacted. It is deliberately cheap and local.
const FORBIDDEN_KEYS = [
  'date', 'session_date', 'observed_at', 'observation_date', 'cutoff_at_utc', 'cutoff_utc',
  'cohort', 'cohort_rank', 'cohort_digest', 'blinding_digest', 'outcome', 'direction', 'band',
  'net_score', 'failed_checks', 'usable_signals', 'usable_families', 'gate', 'gate_value',
  'engine_v1', 'result', 'move_pct', 'market_direction', 'hit', 'miss', 'actual', 'trade',
  'balanced', 'balanced_reason', 'DXY', 'EURUSD', 'XAUUSD', 'NAS100', 'BTCUSD'
];
const SESSION_KEYS = [
  'session_id', 'observations', 'observation_age_business_days', 'absent_fields',
  'release_calendar_staged', 'fed_bias_at_cutoff'
];
const DATE_PATTERN = /\b(19|20)\d{2}-\d{2}-\d{2}\b/;
const SESSION_ID_PATTERN = /^S(0[1-9]|[1-8][0-9]|9[0-8])$/;
const WORDS = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'
];
const TENS = { 2: 'twenty', 3: 'thirty', 4: 'forty', 5: 'fifty', 6: 'sixty', 7: 'seventy', 8: 'eighty', 9: 'ninety' };
function wordsOf(count) {
  if (!Number.isInteger(count) || count < 1 || count > 98) throw new Error('no count word for ' + count);
  if (count < 20) return WORDS[count];
  const tens = Math.floor(count / 10);
  const unit = count % 10;
  const stem = TENS[tens];
  if (!stem) throw new Error('no count word for ' + count);
  return unit === 0 ? stem : stem + '-' + WORDS[unit];
}

function scan(value, visit, path) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => scan(item, visit, path + '[' + index + ']'));
    return;
  }
  if (value && typeof value === 'object') {
    Object.keys(value).forEach(key => {
      visit(key, value[key], path);
      scan(value[key], visit, path + '.' + key);
    });
  }
}

const fields = pack.field_order;
if (!Array.isArray(fields) || fields.length === 0) throw new Error('the pack carries no field_order');
const sessions = pack.sessions;
if (!Array.isArray(sessions) || sessions.length !== pack.experiment.sessions) {
  throw new Error('the pack carries ' + (sessions && sessions.length) + ' sessions, expected ' + pack.experiment.sessions);
}
const count = sessions.length;
const countWord = wordsOf(count);
const lastName = 'S' + String(count).padStart(2, '0');
const range = 'S01 to ' + lastName;
sessions.forEach((session, index) => {
  const expected = 'S' + String(index + 1).padStart(2, '0');
  if (!SESSION_ID_PATTERN.test(session.session_id) || session.session_id !== expected) {
    throw new Error('session ' + index + ' must be ' + expected + ', got ' + session.session_id);
  }
  if (Object.keys(session).join(',') !== SESSION_KEYS.join(',')) {
    throw new Error(session.session_id + ' carries keys ' + Object.keys(session).join(','));
  }
  if (Object.keys(session.observations).join(',') !== fields.join(',')) {
    throw new Error(session.session_id + ' observations do not list the dictionary fields in order');
  }
});
scan(sessions, (key, value, path) => {
  if (FORBIDDEN_KEYS.indexOf(key) !== -1) throw new Error('a forbidden key ' + key + ' survived at ' + path);
  if (typeof value === 'string' && DATE_PATTERN.test(value)) throw new Error('a calendar date survived at ' + path);
});
if (DATE_PATTERN.test(JSON.stringify(sessions))) throw new Error('a calendar date survived in the sessions');

const adjudication = pack.research_adjudication;
if (!adjudication || typeof adjudication.text !== 'string' || adjudication.text.length === 0) {
  throw new Error('the pack carries no research adjudication text');
}
if (DATE_PATTERN.test(adjudication.text)) throw new Error('a calendar date survived in the research adjudication');

const fieldDefinitions = {};
fields.forEach(field => {
  fieldDefinitions[field] = pack.field_definitions[field];
});

const payload = {
  experiment_id: pack.experiment.id,
  research_only: true,
  task:
    'For each of the ' + countWord + ' anonymised weekday mornings below, reach your own view of the US dollar over ' +
    'the following 24 hours: a direction, your own conviction on a 1 to 5 scale, the strongest argument against ' +
    'your own call, and your own trade or no-trade answer. The payload carries the research programme\u2019s final ' +
    'adjudication whole as guidance and caveat; no voting rule, weight, threshold, band formula or trade formula ' +
    'is supplied and none is expected of you.',
  what_you_receive: [
    'sessions: ' + countWord + ' anonymised weekday mornings labelled ' + range + ' in an order that carries no meaning',
    'observations: for every field in field_definitions, the value the dataset supplied for that morning, or null when it supplied none',
    'observation_age_business_days: how many business days old that reading was at the cut-off, null where the value is null',
    'absent_fields: the fields not supplied for that morning, listed again for clarity',
    'release_calendar_staged: true when a verified release calendar was staged for that morning',
    'fed_bias_at_cutoff: the FOMC statement label released at or before the cut-off, with its shift, its level bias, its numeric score and its age in calendar days',
    'research_adjudication: the research programme\u2019s own final USD 25-factor adjudication, supplied whole and unedited',
    'research_sections: the field names this dataset supplies under each factor id, with the adjudication\u2019s own section heading for that factor',
    'conviction_scale, abstention_reasons and value_presentation: how to read a conviction number, an abstention reason, a value and a null'
  ],
  what_is_withheld: [
    'the calendar date of every morning',
    'the engine direction, conviction, trade answer and check results for every morning',
    'every later market outcome: no benchmark level, return or verdict for any morning',
    'which mornings the engine got right or wrong, and which balanced comparison group any morning belongs to'
  ],
  conviction_scale: pack.conviction_scale,
  abstention_reasons: pack.abstention_reasons,
  value_presentation: pack.value_presentation,
  field_definitions: fieldDefinitions,
  research_sections: pack.research_sections,
  // The identity is selected by name: the document id and the registration date in ISO form carry a calendar
  // date, so they stay in the pack and never enter a prompt.
  research_adjudication: {
    title: adjudication.title,
    identity: {
      sha256: adjudication.identity.sha256,
      bytes: adjudication.identity.bytes,
      lines: adjudication.identity.lines,
      source_branch: adjudication.identity.source_branch,
      source_commit: adjudication.identity.source_commit,
      registered_on: adjudication.identity.registered_on_prose
    },
    reading: adjudication.reading,
    text: adjudication.text
  },
  output_contract: {
    format: 'raw JSON only: no markdown fence, no text before or after the JSON',
    top_level: { sessions: 'array of exactly ' + count + ' session objects, S01 first and ' + lastName + ' last' },
    session: {
      session_id: range + ', each exactly once',
      direction: 'BULLISH, BEARISH or NO_CALL',
      conviction: 'your own integer 1 to 5 on conviction_scale, or null when direction is NO_CALL',
      trade: 'your own boolean: true to act on this call, false for no trade; no formula defines it',
      key_factors: 'array of at most three field names from field_definitions; an empty array when nothing was decisive',
      counter_narrative: 'one plain sentence of at most 40 words: the strongest argument against your own call, naming no date and no year',
      rationale: 'one plain sentence of at most 40 words, naming no date and no year',
      abstention_reason: 'null unless direction is NO_CALL, otherwise exactly one of abstention_reasons'
    }
  },
  sessions
};

const systemPrompt = [
  'You are the USD LLM Analysis Challenger V2, a blinded research forecaster.',
  '',
  'You receive ' + countWord + ' anonymised weekday mornings labelled ' + range + ', drawn from a sealed research dataset. ' +
    'For each morning you are given only the point-in-time inputs that were supplied at its 05:00 Europe/London ' +
    'cut-off: the observation values, the age of each reading in business days, whether a release calendar was ' +
    'staged, and the FOMC statement label that had been released at or before the cut-off. The calendar date of ' +
    'each morning, the engine\u2019s own answer, and every later market outcome are withheld. Do not guess dates or ' +
    'years, do not use outside knowledge of what markets did, and do not treat one session as evidence about another.',
  '',
  'The payload also carries research_adjudication: the research programme\u2019s own final USD 25-factor ' +
    'adjudication, supplied whole. Read it as research guidance and caveat, not as a rule set and not as a scoring ' +
    'recipe. No voting rule, weight, threshold, band formula or trade formula is supplied, and none is expected of ' +
    'you: reach your own view for each morning, weigh the evidence as you judge it, discount what you think is ' +
    'weak or double-counted, and say NO_CALL where the evidence does not support a call either way.',
  '',
  'Answer rules:',
  '1. Return raw JSON only. No markdown fence, no text before or after the JSON.',
  '2. Give exactly one answer per session, in order ' + range + ', and no other session ids.',
  '3. direction is BULLISH when you expect the US dollar to strengthen against its main peers over the following ' +
    '24 hours, BEARISH when you expect it to weaken, and NO_CALL when the evidence does not support a call either way.',
  '4. conviction is your own conviction on the 1 to 5 scale shown in conviction_scale. conviction must be null ' +
    'when direction is NO_CALL.',
  '5. trade is your own yes or no: whether you would act on this call. It is yours to answer, and no formula ' +
    'defines it.',
  '6. key_factors lists at most three field names that drove the call, spelled exactly as in field_definitions. ' +
    'Use an empty list when nothing was decisive.',
  '7. counter_narrative is one plain sentence of at most 40 words: the strongest argument against the call you are ' +
    'making (or against calling at all, on a NO_CALL). It names no date and no year.',
  '8. rationale is one plain sentence of at most 40 words and names no date and no year.',
  '9. abstention_reason is null unless direction is NO_CALL, and otherwise exactly one of the values in ' +
    'abstention_reasons.',
  '10. A null observation was not supplied: treat it as absent evidence, never as zero, and say so in the ' +
    'rationale when the absence is what decided the call.',
  '11. Never invent a value and never mention the engine, any benchmark, any outcome or any scoring.',
  '',
  'The reply must match this shape exactly:',
  '{"sessions":[{"session_id":"S01","direction":"BULLISH","conviction":2,"trade":false,' +
    '"key_factors":["us_2y_d5_bps"],"counter_narrative":"One plain sentence.",' +
    '"rationale":"One plain sentence.","abstention_reason":null}]}'
].join('\n');

// The system prompt names no calendar date; the payload's one prose date (the adjudication's own date) is
// carried by the document itself and is not a sealed session date.
if (DATE_PATTERN.test(systemPrompt)) throw new Error('a calendar date survived in the system prompt');

const userPrompt = JSON.stringify(payload);
if (DATE_PATTERN.test(userPrompt)) throw new Error('a calendar date survived in the user prompt');

let absentCells = 0;
let suppliedCells = 0;
sessions.forEach(session => {
  fields.forEach(field => {
    if (session.observations[field] === null) absentCells += 1;
    else suppliedCells += 1;
  });
});

return [{
  json: {
    system_prompt: systemPrompt,
    user_prompt: userPrompt,
    prompt_stats: {
      sessions: sessions.length,
      fields: fields.length,
      supplied_cells: suppliedCells,
      absent_cells: absentCells,
      system_chars: systemPrompt.length,
      user_prompt_chars: userPrompt.length,
      research_adjudication_chars: adjudication.text.length,
      payload_keys: Object.keys(payload)
    },
    session_ids: sessions.map(session => session.session_id),
    key_factor_names: fields
  }
}];
