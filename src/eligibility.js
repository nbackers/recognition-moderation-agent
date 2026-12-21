/**
 * Eligibility rules. Deterministic, and applied before any model sees the nomination.
 *
 * An ineligible nomination is "not accepted" with a reason the nominator can read. That is a
 * programme rule, not a moderation judgement about the content, and the nominee is not notified.
 */

import { normaliseId } from './directory.js';
import { DEFAULT_POLICY } from './policy.js';

const MESSAGES = {
  'nominator-not-found': 'The nominator is not in the employee directory.',
  'nominee-not-found': 'The nominee is not in the employee directory.',
  'self-nomination': 'You cannot nominate yourself.',
  'nominator-inactive': 'The nominator is not an active employee.',
  'nominee-inactive': 'The nominee is not an active employee.',
  'nominee-on-panel': 'The nominee is on the moderation panel for this round and cannot be nominated in it.',
  'unknown-category': 'The category is not part of this programme.',
  'round-mismatch': 'The nomination is for a different round.',
  'round-closed': 'The nomination was submitted outside the round dates.',
  'nominator-category-limit': 'One nomination per nominator per category per round. An earlier nomination in this category is already in.',
};

/**
 * @param {object} nomination
 * @param {{ directory: object, round: { id: string, opensAt: string, closesAt: string,
 *   panel: string[] }, accepted?: object[], policy?: object }} ctx
 *   `accepted` holds nominations already accepted this round, in submission order.
 */
export function checkEligibility(nomination, { directory, round, accepted = [], policy = DEFAULT_POLICY }) {
  const reasons = [];
  const add = (code) => reasons.push({ code, message: MESSAGES[code] });

  const nominator = directory.get(nomination.nominatorUpn);
  const nominee = directory.get(nomination.nomineeUpn);

  if (!nominator) add('nominator-not-found');
  if (!nominee) add('nominee-not-found');
  if (normaliseId(nomination.nominatorUpn) === normaliseId(nomination.nomineeUpn) || (nominator && nominee && nominator.id === nominee.id)) {
    add('self-nomination');
  }
  if (nominator && !nominator.active) add('nominator-inactive');
  if (nominee && !nominee.active) add('nominee-inactive');
  const panel = new Set((round.panel ?? []).map(normaliseId));
  if (nominee && panel.has(normaliseId(nominee.upn))) add('nominee-on-panel');
  if (!policy.categories.includes(nomination.category)) add('unknown-category');
  if (nomination.roundId !== round.id) add('round-mismatch');
  const at = Date.parse(nomination.submittedAt);
  if (!(at >= Date.parse(round.opensAt) && at <= Date.parse(round.closesAt))) add('round-closed');

  const earlier = accepted.find(
    (n) =>
      n.id !== nomination.id &&
      n.roundId === nomination.roundId &&
      n.category === nomination.category &&
      normaliseId(n.nominatorUpn) === normaliseId(nomination.nominatorUpn),
  );
  if (earlier) add('nominator-category-limit');

  return { eligible: reasons.length === 0, reasons, earlierNomination: earlier?.id ?? null };
}

/** Apply eligibility to a batch in submission order, so the first nomination in a category wins. */
export function applyEligibility(nominations, ctx) {
  const ordered = [...nominations].sort((a, b) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt) || a.id.localeCompare(b.id));
  const accepted = [...(ctx.accepted ?? [])];
  const results = new Map();
  for (const n of ordered) {
    const r = checkEligibility(n, { ...ctx, accepted });
    if (r.eligible) accepted.push(n);
    results.set(n.id, r);
  }
  return results;
}
