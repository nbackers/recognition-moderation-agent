/**
 * Moderation decisions and winner decisions. People decide; code checks who may decide and
 * whether enough of them have.
 *
 * A nomination needs two moderators who agree. Each decision is recorded with who, when, what,
 * why, and which flags they acknowledged. A flagged nomination cannot be decided without
 * acknowledging every flag. Records are never mutated: each call returns a new record.
 */

import { checkConflict } from './conflict.js';
import { normaliseId } from './directory.js';
import { DEFAULT_POLICY } from './policy.js';

export const DECISIONS = Object.freeze(['approve', 'return', 'decline']);
const OUTCOME = { approve: 'approved', return: 'returned_to_nominator', decline: 'declined' };
const FINAL = new Set(['approved', 'returned_to_nominator', 'declined', 'not_accepted']);

/**
 * @param {object} record  A nomination record from the pipeline.
 * @param {{ moderatorUpn: string, decision: string, reason?: string, acknowledgedFlagIds?: string[], at: string }} input
 * @param {{ directory: object, panel: string[], policy?: object }} ctx
 */
export function recordDecision(record, input, { directory, panel, policy = DEFAULT_POLICY }) {
  const errors = [];
  const err = (code, message) => errors.push({ code, message });

  if (FINAL.has(record.status)) err('already-final', `This nomination is already ${record.status.replace(/_/g, ' ')}.`);
  if (!DECISIONS.includes(input.decision)) err('unknown-decision', 'Decision must be approve, return or decline.');
  const reason = String(input.reason ?? '').trim();
  if ((input.decision === 'return' || input.decision === 'decline') && !reason) {
    err('reason-required', 'A reason is required to return or decline a nomination.');
  }
  if (reason.length > 500) err('reason-too-long', 'Keep the reason under 500 characters.');

  const conflict = checkConflict(input.moderatorUpn, record, { directory, panel });
  for (const c of conflict.conflicts) err(c.code, c.message);

  const previous = record.decisions ?? [];
  if (previous.some((d) => normaliseId(d.moderatorUpn) === normaliseId(input.moderatorUpn))) {
    err('already-decided', 'Each moderator records one decision per nomination.');
  }

  const required = (record.flags ?? []).map((f) => f.id);
  const acknowledged = new Set(input.acknowledgedFlagIds ?? []);
  const missing = required.filter((id) => !acknowledged.has(id));
  if (missing.length) err('flags-not-acknowledged', `Acknowledge every flag before deciding: ${missing.join(', ')}.`);

  if (errors.length) return { ok: false, errors, record };

  const decision = {
    moderatorUpn: normaliseId(input.moderatorUpn),
    decision: input.decision,
    reason: reason || null,
    acknowledgedFlagIds: required,
    at: input.at,
  };
  const decisions = [...previous, decision];
  return { ok: true, errors: [], record: { ...record, decisions, status: outcome(decisions, policy) } };
}

/** Two agreeing moderators settle it. Disagreement needs another moderator. */
export function outcome(decisions, policy = DEFAULT_POLICY) {
  const tally = {};
  for (const d of decisions) tally[d.decision] = (tally[d.decision] ?? 0) + 1;
  const settled = Object.entries(tally).find(([, n]) => n >= policy.moderatorsRequired);
  if (settled) return OUTCOME[settled[0]];
  if (decisions.length >= policy.moderatorsRequired) return 'panel_split';
  return decisions.length === 0 ? 'awaiting_moderation' : 'awaiting_second_moderator';
}

/**
 * Record a winner. Needs two distinct panel moderators, neither conflicted with the nominee, and
 * at least one approved nomination for that person in that category.
 * @param {{ category: string, nomineeUpn: string, moderatorUpns: string[], at: string }} input
 * @param {{ records: object[], directory: object, panel: string[], policy?: object }} ctx
 */
export function recordWinner(input, { records, directory, panel, policy = DEFAULT_POLICY }) {
  const errors = [];
  const err = (code, message) => errors.push({ code, message });
  const mods = (input.moderatorUpns ?? []).map(normaliseId).filter(Boolean);
  const distinct = [...new Set(mods)];
  if (distinct.length !== mods.length) err('duplicate-moderator', 'The same moderator cannot count twice.');

  const clear = [];
  for (const m of distinct) {
    const c = checkConflict(m, { nomineeUpn: input.nomineeUpn }, { directory, panel });
    if (c.ok) clear.push(m);
    else for (const x of c.conflicts) err(x.code, x.message);
  }
  if (clear.length < policy.moderatorsRequired) {
    err('two-moderators-required', `A winner needs ${policy.moderatorsRequired} moderators without a conflict. ${clear.length} recorded.`);
  }

  const approved = records.filter(
    (r) => r.status === 'approved' && r.category === input.category && normaliseId(r.nomineeUpn) === normaliseId(input.nomineeUpn),
  );
  if (approved.length === 0) err('no-approved-nomination', 'The nominee has no approved nomination in this category.');

  if (errors.length) return { ok: false, errors, winner: null };
  return {
    ok: true,
    errors: [],
    winner: {
      category: input.category,
      nomineeUpn: normaliseId(input.nomineeUpn),
      moderatorUpns: clear,
      approvedNominationIds: approved.map((r) => r.id),
      at: input.at,
    },
  };
}
