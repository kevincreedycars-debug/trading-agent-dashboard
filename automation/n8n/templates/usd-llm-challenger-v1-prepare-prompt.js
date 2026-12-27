// Node: "Prepare blinded prompt". Builds the one request the model receives: the system prompt and
// the user prompt, both strings, carried to the OpenAI node as expressions. It reads the blinded
// pack the previous node loaded and selects fields by name, so anything the pack gains later
// (digests, the selection seed, the dataset seal) never reaches the model unless it is listed here.
const pack = $input.first().json;
if (!pack || pack.schema !== 'usd-l1-llm-challenger-v1-blinded-pack') {
  throw new Error('Prepare blinded prompt needs the blinded pack, got ' + (pack && pack.schema));
}

// Tripwire on the pack, not the only guard: the pack was validated when it was built, and this
// refuses to hand the model anything that looks redacted. It is deliberately cheap and local.
const FORBIDDEN_KEYS = [
  'date', 'session_date', 'observed_at', 'observation_date', 'cutoff_at_utc', 'cutoff_utc',
  'cohort', 'cohort_rank', 'cohort_digest', 'blinding_digest', 'outcome', 'direction', 'band',
  'net_score', 'failed_checks', 'usable_signals', 'usable_families', 'gate', 'gate_value',
  'engine_v1', 'result', 'move_pct', 'market_direction', 'hit', 'miss', 'actual', 'trade',
  'DXY', 'EURUSD', 'XAUUSD', 'NAS100'
];
const SESSION_KEYS = [
  'session_id', 'observations', 'observation_age_business_days', 'absent_fields',
  'release_calendar_staged', 'fed_bias_at_cutoff'
];
const DATE_PATTERN = /\b(19|20)\d{2}-\d{2}-\d{2}\b/;
const SESSION_ID_PATTERN = /^S(0[1-9]|1[0-9]|20)$/;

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

const fieldDefinitions = {};
fields.forEach(field => {
  fieldDefinitions[field] = pack.field_definitions[field];
});

// The frozen-on dates of the decision rules and the rulebook are dropped from what the model reads.
// The two version strings already name the frozen rules, and with the dates gone the prompt carries
// no calendar date at all, so nothing in it can date the era of the sample.
const adjudicator = Object.assign({}, pack.adjudicator);
delete adjudicator.decision_rules_frozen_on;
delete adjudicator.rulebook_frozen_on;

const payload = {
  experiment_id: pack.experiment.id,
  research_only: true,
  task:
    'For each of the twenty anonymised weekday mornings below, give your own call on the US dollar: a ' +
    'direction, a conviction band on the shared 1 to 5 scale, and a trade answer, using only the ' +
    'point-in-time inputs supplied at that morning\'s 05:00 Europe/London cut-off.',
  what_you_receive: [
    'sessions: twenty anonymised weekday mornings labelled S01 to S20 in an order that carries no meaning',
    'observations: for every field in field_definitions, the value the dataset supplied for that morning, or null when it supplied none',
    'observation_age_business_days: how many business days old that reading was at the cut-off, null where the value is null',
    'absent_fields: the fields not supplied for that morning, listed again for clarity',
    'release_calendar_staged: true when a verified release calendar was staged for that morning',
    'fed_bias_at_cutoff: the FOMC statement label released at or before the cut-off, with its shift, its level bias, its numeric score and its age in calendar days',
    'adjudicator: the frozen rulebook this book reads, given so that band numbers and the trade rule mean the same thing to you as they do here',
    'band_scale and value_presentation: how to read a band number, a value and a null'
  ],
  what_is_withheld: [
    'the calendar date of every morning',
    'the engine direction, conviction band, trade answer and check results for every morning',
    'every later market outcome: no benchmark level, return or verdict for any morning',
    'which mornings the engine got right or wrong'
  ],
  band_scale: pack.band_scale,
  value_presentation: pack.value_presentation,
  field_definitions: fieldDefinitions,
  output_contract: {
    format: 'raw JSON only: no markdown fence, no text before or after the JSON',
    top_level: { sessions: 'array of exactly 20 session objects, S01 first and S20 last' },
    session: {
      session_id: 'S01 to S20, each exactly once',
      direction: 'BULLISH, BEARISH or NO_CALL',
      band: 'integer 1 to 5, or null when direction is NO_CALL',
      trade: 'true only when direction is not NO_CALL, band is at least 3, and release_calendar_staged is true; otherwise false',
      key_factors: 'array of at most three field names from field_definitions; an empty array for a NO_CALL made on missing data',
      rationale: 'one plain sentence of at most 40 words, naming no date and no year'
    }
  },
  adjudicator,
  sessions
};

const systemPrompt = [
  'You are the USD LLM Analysis Challenger V1, a blinded research forecaster.',
  '',
  'You receive twenty anonymised weekday mornings labelled S01 to S20, drawn from a sealed research dataset. ' +
    'For each morning you are given only the point-in-time inputs that were supplied at its 05:00 Europe/London ' +
    'cut-off: the observation values, the age of each reading in business days, whether a release calendar was ' +
    'staged, and the FOMC statement label that had been released at or before the cut-off. The calendar date of ' +
    'each morning, the engine\'s own direction, band and trade answer, and every later market outcome are ' +
    'withheld. Do not guess dates or years, do not use outside knowledge of what markets did, and do not treat ' +
    'one session as evidence about another.',
  '',
  'For each morning give the call a careful analyst would make from the inputs shown. You are not asked to ' +
    'reproduce the frozen rulebook in the payload; it is given so that the band numbers and the trade answer mean ' +
    'the same thing to you as they do in this book.',
  '',
  'Answer rules:',
  '1. Return raw JSON only. No markdown fence, no text before or after the JSON.',
  '2. Give exactly one answer per session, in order S01 to S20, and no other session ids.',
  '3. direction is BULLISH when you expect the US dollar to strengthen against its main peers over the following ' +
    '24 hours, BEARISH when you expect it to weaken, and NO_CALL when the inputs do not support a call either way.',
  '4. band is your conviction on the shared 1 to 5 scale shown in band_scale. band must be null when direction ' +
    'is NO_CALL.',
  '5. trade is true only when direction is not NO_CALL, band is at least 3, and release_calendar_staged is true.',
  '6. key_factors lists at most three field names that drove the call, spelled exactly as in field_definitions. ' +
    'Use an empty list for a NO_CALL made because the inputs are missing.',
  '7. rationale is one plain sentence of at most 40 words and names no date and no year.',
  '8. A null observation was not supplied: treat it as absent evidence, never as zero, and say so in the ' +
    'rationale when the absence is what decided the call.',
  '9. Never invent a value and never mention the engine, any benchmark, any outcome or any scoring.',
  '',
  'The reply must match this shape exactly:',
  '{"sessions":[{"session_id":"S01","direction":"BULLISH","band":2,"trade":false,' +
    '"key_factors":["us_2y_d5_bps"],"rationale":"One plain sentence."}]}'
].join('\n');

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
      user_prompt_chars: userPrompt.length
    },
    session_ids: sessions.map(session => session.session_id),
    key_factor_names: fields
  }
}];
