/**
 * Nomination intake: CSV exports, form submissions and the Recognition Assistant all arrive here
 * and leave as the same nomination record.
 *
 * One bad row never blocks the batch. Each row is accepted, rejected with reasons, or marked as a
 * duplicate of an earlier row, and the batch summary says how many of each.
 */

import { decodeCsvInput, parseCsv, neutraliseFormula } from './csv.js';
import { DEFAULT_POLICY } from './policy.js';
import { normaliseId } from './directory.js';

export const REQUIRED_COLUMNS = Object.freeze([
  'submitted_at',
  'round_id',
  'category',
  'nominator_upn',
  'nominee_upn',
  'nomination_text',
]);
export const OPTIONAL_COLUMNS = Object.freeze(['source']);

const UPN = /^[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,24}$/;
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u2060-\u2064\uFEFF]/g;

/** Strip control and zero-width characters, normalise line endings and Unicode form, trim. */
export function cleanText(value) {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL, '')
    .trim();
}

export const dedupeKey = (n) => [n.roundId, n.nominatorUpn, n.nomineeUpn].map(normaliseId).join('|');

/**
 * Validate one nomination's fields. Shared by CSV rows and form submissions.
 * @returns {{ ok: boolean, errors: object[], warnings: object[], nomination: object | null }}
 */
export function validateFields(fields, { roundId, policy = DEFAULT_POLICY, source = 'form' } = {}) {
  const errors = [];
  const warnings = [];
  const err = (code, message) => errors.push({ code, message });
  const warn = (code, message) => warnings.push({ code, message });
  const { limits } = policy;

  const clean = {};
  for (const key of REQUIRED_COLUMNS) {
    let v = cleanText(fields?.[key]);
    if (v.includes('\uFFFD')) warn('replacement-character', `${key} contains characters that did not survive the export.`);
    const n = neutraliseFormula(v);
    if (n.neutralised) {
      warn('formula-neutralised', `${key} started with a formula character and was neutralised.`);
      v = n.value;
    }
    clean[key] = v;
  }

  for (const key of REQUIRED_COLUMNS) if (!clean[key]) err('missing-field', `${key} is required.`);
  for (const key of REQUIRED_COLUMNS.filter((k) => k !== 'nomination_text')) {
    if (clean[key].length > limits.fieldMax) err('field-too-long', `${key} is longer than ${limits.fieldMax} characters.`);
  }

  const text = clean.nomination_text;
  if (text && text.length < limits.textMin) err('text-too-short', `The nomination must be at least ${limits.textMin} characters.`);
  if (text.length > limits.textMax) err('text-too-long', `The nomination must be at most ${limits.textMax} characters.`);

  const nominator = normaliseId(clean.nominator_upn);
  const nominee = normaliseId(clean.nominee_upn);
  if (nominator && !UPN.test(nominator)) err('invalid-upn', 'nominator_upn is not a valid sign-in name.');
  if (nominee && !UPN.test(nominee)) err('invalid-upn', 'nominee_upn is not a valid sign-in name.');

  if (clean.category && !policy.categories.includes(clean.category)) {
    err('unknown-category', `"${clean.category}" is not a category in this programme.`);
  }
  if (roundId && clean.round_id && clean.round_id !== roundId) {
    err('round-mismatch', `Row is for round ${clean.round_id}, not ${roundId}.`);
  }
  const at = Date.parse(clean.submitted_at);
  if (clean.submitted_at && Number.isNaN(at)) err('invalid-date', 'submitted_at is not a valid date and time.');

  if (errors.length) return { ok: false, errors, warnings, nomination: null };
  return {
    ok: true,
    errors,
    warnings,
    nomination: {
      roundId: clean.round_id,
      category: clean.category,
      nominatorUpn: nominator,
      nomineeUpn: nominee,
      text,
      submittedAt: new Date(at).toISOString(),
      source,
      warnings: warnings.map((w) => w.code),
    },
  };
}

/**
 * Import a CSV export of nominations.
 * @param {string | Uint8Array} input
 * @param {{ roundId: string, policy?: object, idPrefix?: string }} options
 */
export function importCsv(input, { roundId, policy = DEFAULT_POLICY, idPrefix = 'NOM' } = {}) {
  const fail = (errors) => ({
    ok: false,
    fileErrors: errors,
    rows: [],
    nominations: [],
    summary: { rowsRead: 0, accepted: 0, rejected: 0, duplicates: 0, neutralisedCells: 0 },
  });

  const decoded = decodeCsvInput(input);
  if (!decoded.ok) return fail(decoded.errors);
  const parsed = parseCsv(decoded.text);
  if (!parsed.ok) return fail(parsed.errors);
  if (parsed.rows.length === 0) return fail([{ code: 'empty-file', message: 'The file has no rows.' }]);

  const header = parsed.rows[0].map((h) => cleanText(h).toLowerCase());
  const missing = REQUIRED_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length) {
    return fail([{ code: 'missing-columns', message: `Missing required columns: ${missing.join(', ')}.` }]);
  }
  if (new Set(header).size !== header.length) {
    return fail([{ code: 'duplicate-columns', message: 'A column name appears more than once.' }]);
  }
  const dataRows = parsed.rows.slice(1);
  if (dataRows.length > policy.limits.rowsMax) {
    return fail([{ code: 'too-many-rows', message: `The file has more than ${policy.limits.rowsMax} rows. Split it.` }]);
  }
  const unknown = header.filter((h) => !REQUIRED_COLUMNS.includes(h) && !OPTIONAL_COLUMNS.includes(h));

  const rows = [];
  const nominations = [];
  const seen = new Map();
  let neutralisedCells = 0;

  dataRows.forEach((cells, index) => {
    const rowNumber = index + 2;
    if (cells.length !== header.length) {
      rows.push({
        row: rowNumber,
        status: 'rejected',
        errors: [{ code: 'column-count', message: `Expected ${header.length} cells, found ${cells.length}.` }],
        warnings: [],
      });
      return;
    }
    const fields = Object.fromEntries(header.map((h, i) => [h, cells[i]]));
    const result = validateFields(fields, { roundId, policy, source: 'csv' });
    neutralisedCells += result.warnings.filter((w) => w.code === 'formula-neutralised').length;
    if (!result.ok) {
      rows.push({ row: rowNumber, status: 'rejected', errors: result.errors, warnings: result.warnings });
      return;
    }
    const key = dedupeKey(result.nomination);
    if (seen.has(key)) {
      rows.push({
        row: rowNumber,
        status: 'duplicate',
        duplicateOf: seen.get(key),
        errors: [],
        warnings: result.warnings,
      });
      return;
    }
    const id = `${idPrefix}-${String(nominations.length + 1).padStart(4, '0')}`;
    seen.set(key, id);
    nominations.push({ id, ...result.nomination, importRow: rowNumber });
    rows.push({ row: rowNumber, status: 'accepted', id, errors: [], warnings: result.warnings });
  });

  const count = (s) => rows.filter((r) => r.status === s).length;
  return {
    ok: true,
    fileErrors: [],
    ignoredColumns: unknown,
    rows,
    nominations,
    summary: {
      rowsRead: dataRows.length,
      accepted: count('accepted'),
      rejected: count('rejected'),
      duplicates: count('duplicate'),
      neutralisedCells,
    },
  };
}

/**
 * A single nomination from a form or the Recognition Assistant. `existing` is used for the
 * same duplicate rule as CSV import.
 */
export function intakeForm(payload, { roundId, policy = DEFAULT_POLICY, id, existing = [], source = 'assistant' } = {}) {
  const result = validateFields(
    {
      submitted_at: payload?.submittedAt,
      round_id: payload?.roundId ?? roundId,
      category: payload?.category,
      nominator_upn: payload?.nominatorUpn,
      nominee_upn: payload?.nomineeUpn,
      nomination_text: payload?.text,
    },
    { roundId, policy, source },
  );
  if (!result.ok) return { ok: false, status: 'rejected', errors: result.errors, warnings: result.warnings };
  const key = dedupeKey(result.nomination);
  const dup = existing.find((n) => dedupeKey(n) === key);
  if (dup) return { ok: false, status: 'duplicate', duplicateOf: dup.id, errors: [], warnings: result.warnings };
  return { ok: true, status: 'accepted', nomination: { id, ...result.nomination }, errors: [], warnings: result.warnings };
}
