// Node: "Validate assessment". Turns the model's reply into twenty fixed-shape answers. The reply is
// paid for and is the only one the diagnostic gets, so a markdown fence or a field out of range is
// repaired and written into validation.repairs rather than thrown away; a reply that cannot be
// matched to the twenty session ids is thrown away, because there is nothing honest to repair.
const MODEL = __MODEL__;

const pack = $('Load blinded sample').first().json;
const fieldNames = pack.field_order;
const expectedIds = pack.sessions.map(session => session.session_id);
const stagedById = new Map(pack.sessions.map(session => [session.session_id, session.release_calendar_staged]));
const DIRECTIONS = ['BULLISH', 'BEARISH', 'NO_CALL'];

function textFrom(value, depth) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    const joined = value.map(part => textFrom(part, depth + 1) || '').join('');
    return joined.length ? joined : null;
  }
  if (typeof value === 'object' && depth < 6) {
    for (const key of ['text', 'content', 'output_text', 'value']) {
      const found = textFrom(value[key], depth + 1);
      if (found) return found;
    }
  }
  return null;
}

const item = $input.first().json;
const message = item.message && typeof item.message === 'object' ? item.message : null;
// The Responses API reply carries an output array that can hold reasoning items beside the message
// item. Only the message items are the model's answer, so they are tried first.
const outputMessages = Array.isArray(item.output)
  ? item.output.filter(part => part && part.type === 'message')
  : null;
const candidates = [
  message ? message.content : null,
  message,
  outputMessages && outputMessages.length ? outputMessages : null,
  item.output,
  item.text,
  item.response,
  item.choices && item.choices[0] && item.choices[0].message ? item.choices[0].message.content : null
];
let raw = null;
for (const candidate of candidates) {
  const found = textFrom(candidate, 0);
  if (found && String(found).trim().length) {
    raw = String(found);
    break;
  }
}
if (raw === null) {
  throw new Error('the model reply carried no text; the item keys were ' + Object.keys(item).join(','));
}

const trimmed = raw.replace(/^\uFEFF/, '').trim();
const unfenced = trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
const fencesStripped = unfenced !== trimmed;
let parsed;
try {
  parsed = JSON.parse(unfenced);
} catch (error) {
  throw new Error(
    'the model reply is not JSON (' + error.message + '); first 200 characters: ' + unfenced.slice(0, 200)
  );
}
if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.sessions)) {
  throw new Error('the model reply must be an object with a sessions array');
}
if (parsed.sessions.length !== expectedIds.length) {
  throw new Error('the model answered ' + parsed.sessions.length + ' sessions, expected ' + expectedIds.length);
}

const byId = new Map();
for (const entry of parsed.sessions) {
  if (!entry || typeof entry !== 'object') throw new Error('a session answer is not an object');
  const id = String(entry.session_id || '').trim().toUpperCase();
  if (!expectedIds.includes(id)) throw new Error('the model answered an unknown session id ' + JSON.stringify(entry.session_id));
  if (byId.has(id)) throw new Error('the model answered ' + id + ' twice');
  byId.set(id, entry);
}
const missing = expectedIds.filter(id => !byId.has(id));
if (missing.length) throw new Error('the model left out ' + missing.join(', '));

const repairs = [];
const assessment = expectedIds.map(id => {
  const entry = byId.get(id);
  const staged = stagedById.get(id) === true;

  let direction = String(entry.direction || '').trim().toUpperCase();
  if (!DIRECTIONS.includes(direction)) {
    repairs.push(id + ': direction ' + JSON.stringify(entry.direction) + ' read as NO_CALL');
    direction = 'NO_CALL';
  }

  let band = entry.band === null || entry.band === undefined ? null : Number(entry.band);
  if (band !== null && !Number.isFinite(band)) {
    repairs.push(id + ': band ' + JSON.stringify(entry.band) + ' read as null');
    band = null;
  }
  if (direction === 'NO_CALL') {
    if (band !== null) {
      repairs.push(id + ': band ' + band + ' dropped because direction is NO_CALL');
      band = null;
    }
  } else if (band === null) {
    repairs.push(id + ': band missing on a directional call, set to 1');
    band = 1;
  } else {
    const rounded = Math.round(band);
    if (rounded !== band) repairs.push(id + ': band ' + band + ' rounded to ' + rounded);
    band = Math.min(5, Math.max(1, rounded));
    if (band !== rounded) repairs.push(id + ': band ' + rounded + ' clamped to ' + band);
  }

  const trade = direction !== 'NO_CALL' && band !== null && band >= 3 && staged;
  if (entry.trade !== trade) {
    repairs.push(id + ': trade ' + JSON.stringify(entry.trade) + ' read as ' + trade + ' from the stated rule');
  }

  let keyFactors = [];
  if (Array.isArray(entry.key_factors)) {
    for (const name of entry.key_factors) {
      const clean = String(name === null || name === undefined ? '' : name).trim();
      if (!fieldNames.includes(clean)) {
        repairs.push(id + ': key factor ' + JSON.stringify(name) + ' is not a supplied field name, dropped');
        continue;
      }
      if (keyFactors.includes(clean)) continue;
      keyFactors.push(clean);
    }
    if (keyFactors.length > 3) {
      repairs.push(id + ': ' + keyFactors.length + ' key factors trimmed to 3');
      keyFactors = keyFactors.slice(0, 3);
    }
  } else if (entry.key_factors !== undefined && entry.key_factors !== null) {
    repairs.push(id + ': key_factors was not a list, read as an empty list');
  }

  let rationale = typeof entry.rationale === 'string' ? entry.rationale.trim() : '';
  if (!rationale) {
    if (entry.rationale !== undefined && entry.rationale !== null) {
      repairs.push(id + ': rationale was not text, read as empty');
    }
    rationale = '';
  }
  const words = rationale ? rationale.split(/\s+/).length : 0;
  if (words > 60) repairs.push(id + ': rationale has ' + words + ' words, kept as sent');

  return { session_id: id, direction, band, trade, key_factors: keyFactors, rationale };
});

const directionCounts = {};
const bandCounts = {};
assessment.forEach(answer => {
  directionCounts[answer.direction] = (directionCounts[answer.direction] || 0) + 1;
  const bandKey = answer.band === null ? 'null' : String(answer.band);
  bandCounts[bandKey] = (bandCounts[bandKey] || 0) + 1;
});

// The Responses API reports tokens as input_tokens, output_tokens and total_tokens, with the cached
// input and the reasoning tokens in their own detail blocks. They are read out here once so the
// report and the cost line never have to know the shape.
const usage = item.usage && typeof item.usage === 'object' ? item.usage : null;
const tokens = usage ? {
  input_tokens: usage.input_tokens === undefined ? null : usage.input_tokens,
  cached_input_tokens: usage.input_tokens_details && usage.input_tokens_details.cached_tokens !== undefined
    ? usage.input_tokens_details.cached_tokens
    : null,
  output_tokens: usage.output_tokens === undefined ? null : usage.output_tokens,
  reasoning_tokens: usage.output_tokens_details && usage.output_tokens_details.reasoning_tokens !== undefined
    ? usage.output_tokens_details.reasoning_tokens
    : null,
  total_tokens: usage.total_tokens === undefined ? null : usage.total_tokens
} : null;

return [{
  json: {
    assessment,
    validation: {
      sessions: assessment.length,
      reordered: assessment.map(answer => answer.session_id).join(',') !==
        parsed.sessions.map(entry => String(entry.session_id || '').trim().toUpperCase()).join(','),
      fences_stripped: fencesStripped,
      repairs,
      direction_counts: directionCounts,
      band_counts: bandCounts,
      trades: assessment.filter(answer => answer.trade).length,
      reply_chars: raw.length
    },
    model: {
      provider: MODEL.provider,
      node: MODEL.node,
      model_id: MODEL.model_id,
      api: MODEL.api,
      reasoning_effort: MODEL.reasoning_effort,
      built_in_tools: MODEL.built_in_tools,
      returned_model: item.model === undefined ? null : item.model,
      status: item.status === undefined ? null : item.status,
      incomplete_details: item.incomplete_details === undefined ? null : item.incomplete_details,
      reasoning: item.reasoning === undefined ? null : item.reasoning,
      usage,
      tokens,
      finish_reason: item.finish_reason || null,
      raw_reply: raw
    }
  }
}];
