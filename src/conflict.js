/**
 * Conflict of interest for moderators. A moderator cannot decide on a nomination when they:
 *   - are not on this round's panel
 *   - wrote it, or are the nominee
 *   - are on the nominee's team
 *   - are anywhere in the nominee's reporting line
 * The same rule applies to winner decisions. It lives in code, so it holds however the request
 * reaches the system (Teams card, workbench, Copilot Studio, API).
 */

import { normaliseId } from './directory.js';

const MESSAGES = {
  'not-on-panel': 'is not on the moderation panel for this round.',
  'moderator-is-nominator': 'wrote this nomination.',
  'moderator-is-nominee': 'is the nominee.',
  'same-team-as-nominee': "is on the nominee's team.",
  'manages-nominee': "is in the nominee's reporting line.",
  'unknown-moderator': 'is not in the employee directory.',
};

/**
 * @param {string} moderatorUpn
 * @param {{ nominatorUpn?: string, nomineeUpn: string }} subject  A nomination, or a winner decision.
 * @param {{ directory: object, panel: string[] }} ctx
 */
export function checkConflict(moderatorUpn, subject, { directory, panel }) {
  const conflicts = [];
  const add = (code) => conflicts.push({ code, message: `${moderatorUpn} ${MESSAGES[code]}` });
  const mod = directory.get(moderatorUpn);
  const nominee = directory.get(subject.nomineeUpn);

  if (!mod) add('unknown-moderator');
  if (!new Set(panel.map(normaliseId)).has(normaliseId(moderatorUpn))) add('not-on-panel');
  if (subject.nominatorUpn && normaliseId(subject.nominatorUpn) === normaliseId(moderatorUpn)) add('moderator-is-nominator');
  if (normaliseId(subject.nomineeUpn) === normaliseId(moderatorUpn)) add('moderator-is-nominee');
  if (mod && nominee && mod.id !== nominee.id && mod.team === nominee.team) add('same-team-as-nominee');
  if (mod && nominee && directory.isInManagementChain(mod.id, nominee.id)) add('manages-nominee');
  return { ok: conflicts.length === 0, conflicts };
}
