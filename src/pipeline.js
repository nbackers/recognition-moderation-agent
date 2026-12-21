/**
 * The moderation pipeline for one nomination, and the Citation Writer step for one winner.
 *
 *   intake record -> eligibility -> content floors (+ platform signals) -> fence and mask
 *   -> Moderation Analyst (strict JSON, one retry) -> merge flags (add only) -> route
 *   -> guard the suggested citation -> redacted public preview
 *
 * Agents are passed in as functions so the same code runs with Foundry, a recorded response or
 * a planted fault. Nothing here approves, declines, chooses a winner or sends.
 */

import { scanContent, redact, maskForModel } from './content.js';
import { fenceUntrusted } from './fence.js';
import { MODERATION_ANALYST_SCHEMA, CITATION_WRITER_SCHEMA, callWithRetry, parseAgentOutput } from './schema.js';
import { mergeFlags, routeNomination, qualityHints, platformFlags } from './moderation.js';
import { checkEligibility } from './eligibility.js';
import { checkPublicText, guardCitation } from './citation.js';
import { DEFAULT_POLICY } from './policy.js';

/** The prompt input for the Moderation Analyst. Customer details masked, text fenced. */
export function analystInput(record, codeFlags) {
  const masked = maskForModel(record.text, codeFlags);
  return JSON.stringify({
    nomination_id: record.id,
    nominated_category: record.category,
    nomination: fenceUntrusted(masked, { label: record.id }).fenced,
    code_flags: codeFlags.map((f) => ({
      id: f.id,
      category: f.category,
      reason: f.reason,
      quote: f.category === 'customer_pii' ? '[customer detail removed]' : f.text,
    })),
  });
}

/**
 * @param {object} nomination  From intake.
 * @param {{ directory: object, round: object, policy?: object, eligibility?: object,
 *   analyst?: (req: { input: string, attempt: number, previousErrors: string[] }) => Promise<unknown> | unknown,
 *   contentSafety?: object }} ctx
 */
export async function moderateNomination(nomination, { directory, round, policy = DEFAULT_POLICY, eligibility, analyst, contentSafety }) {
  const events = [{ stage: 'received', source: nomination.source }];
  const nominee = directory.get(nomination.nomineeUpn);
  const groups = nominee ? { team: nominee.team, site: nominee.site, shift: nominee.shift, roleLevel: nominee.roleLevel } : {};
  const base = { ...nomination, nominee: groups, decisions: [], events };

  const elig = eligibility ?? checkEligibility(nomination, { directory, round, policy });
  events.push({ stage: 'eligibility', eligible: elig.eligible, reasons: elig.reasons.map((r) => r.code) });
  if (!elig.eligible) {
    return {
      ...base,
      status: 'not_accepted',
      queue: 'not_accepted',
      eligibility: elig,
      flags: [],
      ai: { status: 'not_run', attempts: [], reading: null },
      modelNotes: [],
      suggestedCitation: null,
      nominatorSuggestion: null,
      publicPreview: null,
      quality: qualityHints(nomination.text, policy.limits),
    };
  }

  const codeFlags = [
    ...scanContent(nomination.text, { directory, nomineeUpn: nomination.nomineeUpn }),
  ];
  const pFlags = contentSafety ? platformFlags(contentSafety, { startId: 1 }) : [];
  events.push({ stage: 'content_floors', flags: codeFlags.map((f) => f.category), platform: pFlags.map((f) => f.category) });

  let ai = { status: 'not_run', attempts: [], value: null };
  if (analyst) {
    const input = analystInput(nomination, codeFlags);
    ai = await callWithRetry((attempt, previousErrors) => analyst({ input, attempt, previousErrors }), MODERATION_ANALYST_SCHEMA);
  }
  const notes = [];
  let reading = ai.value;
  if (reading && reading.nomination_id !== nomination.id) {
    notes.push({ code: 'wrong-nomination-id', message: 'The model answered for a different nomination. Its reading is discarded.' });
    reading = null;
    ai = { ...ai, status: 'invalid_output' };
  }
  events.push({ stage: 'moderation_analyst', status: ai.status, attempts: ai.attempts.length });

  const merged = mergeFlags([...codeFlags, ...pFlags], reading, nomination.text);
  notes.push(...merged.notes);
  const route = routeNomination({ eligible: true, flags: merged.flags, aiStatus: ai.status });
  if (reading?.recommendation === 'ready_for_panel' && merged.flags.length) {
    notes.push({ code: 'model-recommendation-overridden', message: 'The model said "ready for panel". Flags route this nomination to flagged review.' });
  }
  if (reading && reading.value_alignment.category !== nomination.category) {
    notes.push({ code: 'model-suggests-other-category', message: `The model thinks this reads more like ${reading.value_alignment.category}. Moderators decide.` });
  }

  const guardCtx = { flags: merged.flags, directory, nomineeUpns: [nomination.nomineeUpn], maxLength: policy.limits.citationMax };
  let suggestedCitation = null;
  if (reading?.suggested_citation) {
    const check = checkPublicText(reading.suggested_citation, guardCtx);
    suggestedCitation = { text: check.ok ? reading.suggested_citation : null, rejectedText: check.ok ? null : reading.suggested_citation, status: check.ok ? 'passed' : 'rejected', errors: check.errors };
  }
  let nominatorSuggestion = null;
  const improvement = reading?.specificity?.suggested_improvement;
  if (improvement) {
    const check = checkPublicText(improvement, { ...guardCtx, maxLength: 400 });
    nominatorSuggestion = check.ok ? improvement : null;
    if (!check.ok) notes.push({ code: 'suggestion-dropped', message: 'The suggestion for the nominator repeated flagged text and was dropped.' });
  }
  events.push({ stage: 'routed', queue: route.queue });

  return {
    ...base,
    status: route.status,
    queue: route.queue,
    requiresFlagAcknowledgement: route.requiresFlagAcknowledgement,
    routeNotes: route.notes,
    eligibility: elig,
    flags: merged.flags,
    ai: {
      status: ai.status,
      attempts: ai.attempts,
      reading: reading
        ? {
            alignment: reading.value_alignment,
            specificity: { score: reading.specificity.score, reason: reading.specificity.reason },
            recommendation: reading.recommendation,
            modelFlags: (reading.content_flags ?? []).map((f) => f.category),
          }
        : null,
    },
    modelNotes: notes,
    suggestedCitation,
    nominatorSuggestion,
    publicPreview: redact(nomination.text, merged.flags),
    quality: qualityHints(nomination.text, policy.limits),
  };
}

/** The Citation Writer sees only the redacted public preview of approved nominations. */
export function citationWriterInput(winner, records) {
  const approved = records.filter((r) => winner.approvedNominationIds.includes(r.id));
  return JSON.stringify({
    nominee_upn: winner.nomineeUpn,
    category: winner.category,
    approved_nominations: approved.map((r) => ({ id: r.id, text: fenceUntrusted(r.publicPreview, { label: r.id }).fenced })),
  });
}

/**
 * Draft, guard, and on failure give the writer one more attempt with the guard's reasons.
 * Two failures: a person writes the citation.
 */
export async function writeCitation(winner, { records, directory, writer, policy = DEFAULT_POLICY, maxAttempts = 2 }) {
  const attempts = [];
  let previousErrors = [];
  const input = citationWriterInput(winner, records);
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const raw = await writer({ input, attempt, previousErrors });
    if (raw === undefined) break;
    const parsed = parseAgentOutput(raw, CITATION_WRITER_SCHEMA);
    if (!parsed.ok) {
      attempts.push({ attempt, ok: false, errors: parsed.errors.map((e) => ({ code: 'schema', message: e })) });
      previousErrors = parsed.errors;
      continue;
    }
    const guard = guardCitation(parsed.value, { winner, records, directory, policy });
    attempts.push({ attempt, ok: guard.ok, errors: guard.errors, text: parsed.value.citation });
    if (guard.ok) return { status: 'passed', text: parsed.value.citation, check: { ok: true, errors: [] }, attempts };
    previousErrors = guard.errors.map((e) => e.message);
  }
  return { status: 'needs_person', text: null, check: { ok: false, errors: attempts.at(-1)?.errors ?? [] }, attempts };
}
