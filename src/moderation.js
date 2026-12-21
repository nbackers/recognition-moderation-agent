/**
 * Combining the code's content flags with the Moderation Analyst's reading.
 *
 * The rule: the model may add flags, never remove one. A code flag the model disagrees with is
 * kept, marked "model disagreed", and shown to the moderator with the model's note. The model's
 * recommendation is advice displayed to people; it never sets a status.
 */

const overlaps = (a, b) => a.start !== null && b.start !== null && a.start < b.end && a.end > b.start;

/**
 * @param {import('./content.js').Flag[]} codeFlags
 * @param {object | null} reading  A schema-valid Moderation Analyst response, or null.
 * @param {string} text  The original nomination text (model quotes are located in it).
 */
export function mergeFlags(codeFlags, reading, text) {
  const flags = codeFlags.map((f) => ({ ...f, corroboratedByModel: false, modelDisagreed: false, modelNote: null }));
  const notes = [];
  if (!reading) return { flags, notes };

  const byId = new Map(flags.map((f) => [f.id, f]));
  for (const a of reading.code_flag_assessments ?? []) {
    const f = byId.get(a.flag_id);
    if (!f) {
      notes.push({ code: 'unknown-flag-assessed', message: `The model assessed flag ${a.flag_id}, which does not exist. Ignored.` });
      continue;
    }
    if (a.agrees === false) {
      f.modelDisagreed = true;
      f.modelNote = a.note;
      notes.push({ code: 'model-disagreed-with-code-flag', message: `The model disagreed with ${f.id} (${f.category}). The flag is kept; a moderator decides.` });
    }
  }

  // A code flag the model did not mention at all is also kept. Silence is not clearance.
  let next = flags.length + 1;
  for (const mf of reading.content_flags ?? []) {
    const quote = String(mf.quote ?? '');
    const at = quote ? text.indexOf(quote) : -1;
    const candidate = {
      category: mf.category,
      start: at >= 0 ? at : null,
      end: at >= 0 ? at + quote.length : null,
    };
    const same = flags.find((f) => f.source === 'code' && f.category === mf.category && overlaps(f, candidate));
    if (same) {
      same.corroboratedByModel = true;
      continue;
    }
    if (at < 0) {
      notes.push({ code: 'model-quote-not-found', message: `The model flagged ${mf.category} with a quote that is not in the text. Kept without a span.` });
    }
    flags.push({
      id: `F${next++}`,
      category: mf.category,
      code: 'model-flag',
      start: candidate.start,
      end: candidate.end,
      text: at >= 0 ? quote : '',
      reason: mf.reason,
      source: 'model',
      corroboratedByModel: true,
      modelDisagreed: false,
      modelNote: null,
    });
  }
  return { flags, notes };
}

/**
 * Which queue a nomination goes to. There is no path to approved or declined here: every
 * accepted nomination waits for moderators.
 */
export function routeNomination({ eligible, flags, aiStatus }) {
  if (!eligible) return { status: 'not_accepted', queue: 'not_accepted', requiresFlagAcknowledgement: false, notes: [] };
  const notes = [];
  if (aiStatus !== 'ok') notes.push('AI reading unavailable for this nomination. Moderate it without one; the code flags still apply.');
  const flagged = flags.length > 0;
  return {
    status: 'awaiting_moderation',
    queue: flagged ? 'flagged_review' : 'standard_review',
    requiresFlagAcknowledgement: flagged,
    notes,
  };
}

/**
 * Platform signals from Azure AI Content Safety (text analysis and Prompt Shields), mapped to
 * flags. They can only add flags. Severity threshold is a policy choice; 2 is a cautious default
 * on the 0-7 scale. Verify the response shape against the API version you use.
 */
export function platformFlags(result, { severityThreshold = 2, startId = 1 } = {}) {
  const out = [];
  const map = { Hate: 'inappropriate', Sexual: 'inappropriate', Violence: 'inappropriate', SelfHarm: 'health' };
  for (const c of result?.categoriesAnalysis ?? []) {
    if (typeof c.severity === 'number' && c.severity >= severityThreshold && map[c.category]) {
      out.push({ category: map[c.category], code: `content-safety-${c.category.toLowerCase()}`, reason: `Azure AI Content Safety: ${c.category} severity ${c.severity}.` });
    }
  }
  const attack = result?.userPromptAnalysis?.attackDetected || (result?.documentsAnalysis ?? []).some((d) => d.attackDetected);
  if (attack) out.push({ category: 'injection', code: 'prompt-shields', reason: 'Prompt Shields detected an attack in the nomination text.' });
  return out.map((f, i) => ({ id: `P${startId + i}`, start: null, end: null, text: '', source: 'platform', ...f }));
}

/** Deterministic quality hint, independent of the model. */
export function qualityHints(text, { vagueWordCount = 12 } = {}) {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean).length;
  const hints = [];
  if (words < vagueWordCount) hints.push({ code: 'short-nomination', message: `Only ${words} words. Specific examples make stronger nominations.` });
  return { words, hints };
}
