/**
 * Public-text guard. Anything that will be published (a suggested citation, the Citation
 * Writer's draft, an announcement) passes here first.
 *
 * A public text fails if it:
 *   - is empty or longer than the limit
 *   - repeats any flagged span, or any four consecutive words of one
 *   - trips a content floor itself (health, HR, customer data, profanity, complaint, injection)
 *   - contains an email address or a link
 *   - names another employee who is not a nominee of this award
 * The Citation Writer additionally may only draw on approved nominations for that nominee.
 */

import { scanContent } from './content.js';
import { normaliseId } from './directory.js';
import { DEFAULT_POLICY } from './policy.js';

const norm = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function shingles(s, n = 4) {
  const w = norm(s).split(' ').filter(Boolean);
  const out = [];
  for (let i = 0; i + n <= w.length; i += 1) out.push(w.slice(i, i + n).join(' '));
  return out;
}

/**
 * @param {string} text
 * @param {{ flags?: Array<{ text: string, category: string }>, directory?: object,
 *   nomineeUpns?: string[], maxLength?: number }} ctx
 */
export function checkPublicText(text, { flags = [], directory, nomineeUpns = [], maxLength = DEFAULT_POLICY.limits.citationMax } = {}) {
  const errors = [];
  const t = String(text ?? '').trim();
  if (!t) return { ok: false, errors: [{ code: 'empty', message: 'The public text is empty.' }] };
  if (t.length > maxLength) errors.push({ code: 'too-long', message: `Longer than ${maxLength} characters.` });

  const padded = ` ${norm(t)} `;
  for (const f of flags) {
    if (!f.text) continue;
    const span = norm(f.text);
    if (span && padded.includes(` ${span} `)) {
      errors.push({ code: 'contains-flagged-text', message: `Repeats flagged text (${f.category}): "${f.text}".` });
      continue;
    }
    if (shingles(f.text).some((sh) => padded.includes(` ${sh} `))) {
      errors.push({ code: 'contains-flagged-text', message: `Repeats part of a flagged passage (${f.category}).` });
    }
  }

  for (const f of scanContent(t, { directory, nomineeUpn: nomineeUpns[0], coNomineeUpns: nomineeUpns.slice(1) })) {
    errors.push({ code: `content-floor:${f.category}`, message: `${f.reason} ("${f.text}")` });
  }

  if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(t)) errors.push({ code: 'contains-address', message: 'Contains an email address.' });
  if (/https?:\/\/|www\.|\]\(/i.test(t)) errors.push({ code: 'contains-link', message: 'Contains a link.' });

  if (directory) {
    const allowed = new Set(nomineeUpns.map(normaliseId));
    for (const e of directory.all()) {
      if (allowed.has(normaliseId(e.upn))) continue;
      const re = new RegExp(`\\b${e.displayName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
      if (re.test(t)) errors.push({ code: 'names-other-employee', message: `Names ${e.displayName}, who is not a nominee for this award.` });
    }
  }

  const unique = [];
  for (const e of errors) if (!unique.some((u) => u.code === e.code && u.message === e.message)) unique.push(e);
  return { ok: unique.length === 0, errors: unique };
}

/**
 * Check a Citation Writer response against the approved nominations for that winner.
 * @param {object} output  Schema-valid Citation Writer output.
 * @param {{ winner: { nomineeUpn: string, category: string }, records: object[], directory: object, policy?: object }} ctx
 *   `records` are the nomination records for the round (with status and flags).
 */
export function guardCitation(output, { winner, records, directory, policy = DEFAULT_POLICY }) {
  const errors = [];
  if (normaliseId(output.nominee_upn) !== normaliseId(winner.nomineeUpn)) {
    errors.push({ code: 'wrong-nominee', message: 'The citation is for a different person.' });
  }
  if (output.category !== winner.category) errors.push({ code: 'wrong-category', message: 'The citation is for a different category.' });

  const byId = new Map(records.map((r) => [r.id, r]));
  const sources = [];
  for (const id of output.source_nomination_ids) {
    const r = byId.get(id);
    if (!r) {
      errors.push({ code: 'unknown-source', message: `Cites ${id}, which does not exist.` });
    } else if (r.status !== 'approved' || normaliseId(r.nomineeUpn) !== normaliseId(winner.nomineeUpn) || r.category !== winner.category) {
      errors.push({ code: 'unapproved-source', message: `Cites ${id}, which is not an approved nomination for this award.` });
    } else {
      sources.push(r);
    }
  }

  // Flagged spans from every nomination about this person (or cited), approved or not: a
  // detail flagged anywhere must not surface in the citation.
  const cited = new Set(output.source_nomination_ids);
  const related = records.filter((r) => cited.has(r.id) || normaliseId(r.nomineeUpn) === normaliseId(winner.nomineeUpn));
  const check = checkPublicText(output.citation, {
    flags: related.flatMap((r) => r.flags ?? []),
    directory,
    nomineeUpns: [winner.nomineeUpn],
    maxLength: policy.limits.citationMax,
  });
  errors.push(...check.errors);
  return { ok: errors.length === 0, errors };
}
