/**
 * Output contracts for the two Foundry agents, and a small validator.
 *
 * Each agent has a strict JSON schema response format in Foundry, and the same schema is checked
 * again here. Structured output narrows what a model returns; it does not replace checking it.
 * The local schemas also carry length and range limits that strict mode does not accept;
 * `toStrict` removes those for the Foundry definition (see foundry/schemas/).
 */

import { CATEGORIES, FLAG_CATEGORIES } from './policy.js';

const str = (maxLength) => ({ type: 'string', maxLength });
const obj = (properties) => ({
  type: 'object',
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});

export const MODERATION_ANALYST_SCHEMA = obj({
  nomination_id: str(40),
  value_alignment: obj({
    category: { type: 'string', enum: [...CATEGORIES] },
    alignment: { type: 'string', enum: ['strong', 'partial', 'weak', 'none'] },
    rationale: str(400),
  }),
  specificity: obj({
    score: { type: 'integer', minimum: 1, maximum: 5 },
    reason: str(300),
    suggested_improvement: { type: ['string', 'null'], maxLength: 400 },
  }),
  content_flags: {
    type: 'array',
    maxItems: 20,
    items: obj({
      category: { type: 'string', enum: [...FLAG_CATEGORIES] },
      quote: str(300),
      reason: str(300),
    }),
  },
  code_flag_assessments: {
    type: 'array',
    maxItems: 20,
    items: obj({
      flag_id: str(10),
      agrees: { type: 'boolean' },
      note: str(300),
    }),
  },
  suggested_citation: { type: ['string', 'null'], maxLength: 400 },
  recommendation: { type: 'string', enum: ['ready_for_panel', 'needs_attention', 'suggest_return_to_nominator'] },
});

export const CITATION_WRITER_SCHEMA = obj({
  nominee_upn: str(254),
  category: { type: 'string', enum: [...CATEGORIES] },
  citation: str(600),
  source_nomination_ids: { type: 'array', minItems: 1, maxItems: 20, items: str(40) },
});

const LOCAL_ONLY = ['maxLength', 'minLength', 'minimum', 'maximum', 'maxItems', 'minItems', 'pattern'];

/** The schema as sent to Foundry: same shape, without keywords strict mode does not accept. */
export function toStrict(schema) {
  if (Array.isArray(schema)) return schema.map(toStrict);
  if (!schema || typeof schema !== 'object') return schema;
  const out = {};
  for (const [k, v] of Object.entries(schema)) {
    if (LOCAL_ONLY.includes(k)) continue;
    out[k] = k === 'enum' || k === 'required' ? v : toStrict(v);
  }
  return out;
}

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);

/** Validate a value against the subset of JSON Schema used above. Returns a list of errors. */
export function validate(schema, value, path = '$') {
  const errors = [];
  const types = Array.isArray(schema.type) ? schema.type : schema.type ? [schema.type] : [];
  const actual = typeOf(value);
  if (types.length && !types.includes(actual) && !(actual === 'integer' && types.includes('number'))) {
    return [`${path}: expected ${types.join(' or ')}, got ${actual}`];
  }
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: not one of the allowed values`);
  if (actual === 'string') {
    if (schema.maxLength !== undefined && value.length > schema.maxLength) errors.push(`${path}: longer than ${schema.maxLength}`);
    if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${path}: shorter than ${schema.minLength}`);
  }
  if (actual === 'integer' || actual === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path}: below ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path}: above ${schema.maximum}`);
  }
  if (actual === 'array') {
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${path}: more than ${schema.maxItems} items`);
    if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${path}: fewer than ${schema.minItems} items`);
    if (schema.items) value.forEach((v, i) => errors.push(...validate(schema.items, v, `${path}[${i}]`)));
  }
  if (actual === 'object' && schema.properties) {
    for (const key of schema.required ?? []) if (!(key in value)) errors.push(`${path}.${key}: required`);
    for (const key of Object.keys(value)) {
      if (!(key in schema.properties)) {
        if (schema.additionalProperties === false) errors.push(`${path}.${key}: not allowed`);
        continue;
      }
      errors.push(...validate(schema.properties[key], value[key], `${path}.${key}`));
    }
  }
  return errors;
}

/**
 * Parse an agent's raw response. Only a bare JSON object is accepted: prose, markdown code fences
 * or a JSON object with commentary around it are all invalid output.
 */
export function parseAgentOutput(raw, schema) {
  let value = raw;
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (!t.startsWith('{') || !t.endsWith('}')) return { ok: false, value: null, errors: ['not-json: response is not a bare JSON object'] };
    try {
      value = JSON.parse(t);
    } catch (e) {
      return { ok: false, value: null, errors: [`not-json: ${e.message}`] };
    }
  }
  if (typeOf(value) !== 'object') return { ok: false, value: null, errors: ['not-json: response is not a JSON object'] };
  const errors = validate(schema, value);
  return errors.length ? { ok: false, value: null, errors } : { ok: true, value, errors: [] };
}

/**
 * Call an agent with at most one retry. `call(attempt, previousErrors)` returns the raw response.
 * Two invalid responses stop: the caller carries on without the agent, and a person is told.
 */
export async function callWithRetry(call, schema, { maxAttempts = 2 } = {}) {
  const attempts = [];
  let previous = [];
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const raw = await call(attempt, previous);
    if (raw === undefined) break;
    const parsed = parseAgentOutput(raw, schema);
    attempts.push({ attempt, ok: parsed.ok, errors: parsed.errors });
    if (parsed.ok) return { status: 'ok', value: parsed.value, attempts };
    previous = parsed.errors;
  }
  return { status: attempts.length ? 'invalid_output' : 'not_run', value: null, attempts };
}
