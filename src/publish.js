/**
 * The publish gate, and outbound message preparation. Nothing here sends: it returns a plan that
 * the Power Automate flow executes only when status is "ready_to_send". Approval is not delivery:
 * the flow records each delivery separately.
 */

import { checkRecipients } from './outbound.js';
import { managerNotificationCard, winnerAnnouncementCard, nominatorFeedbackMessage } from './cards.js';
import { normaliseId } from './directory.js';
import { DEFAULT_POLICY } from './policy.js';

/**
 * @param {{ winner: object | null, citation: { text: string, check: { ok: boolean } } | null,
 *   recipients: Array<string | object>, directory: object, round: object, policy?: object }} input
 */
export function prepareAnnouncement({ winner, citation, recipients, directory, round, policy = DEFAULT_POLICY }) {
  const reasons = [];
  const mods = new Set((winner?.moderatorUpns ?? []).map(normaliseId));
  if (!winner) reasons.push({ code: 'no-winner-decision', message: 'No winner decision is recorded.' });
  else if (mods.size < policy.moderatorsRequired) {
    reasons.push({ code: 'panel-decision-required', message: `A winner decision needs ${policy.moderatorsRequired} moderators. ${mods.size} recorded.` });
  }
  if (!citation?.check?.ok) reasons.push({ code: 'citation-not-cleared', message: 'The citation has not passed the public-text guard.' });
  if (reasons.length) return { status: 'blocked', reasons, card: null, recipients: { allowed: [], blocked: [] } };

  const r = checkRecipients(recipients, policy.outbound);
  const nominee = directory.get(winner.nomineeUpn);
  const card = winnerAnnouncementCard({ winner, nominee, citation: citation.text, round, programme: policy.programme });
  if (!r.ok) {
    return {
      status: 'held',
      reasons: [{ code: 'recipient-blocked', message: 'One or more recipients are not on the allow-list. Nothing is sent until a person fixes the list.' }],
      card,
      recipients: r,
    };
  }
  return { status: 'ready_to_send', reasons: [], card, recipients: r };
}

/** Manager notification on acceptance. No nomination text, no nominator, no flags. */
export function prepareManagerNotification(record, { directory, round, policy = DEFAULT_POLICY, programmeUrl = '${{PROGRAMME_URL}}' }) {
  if (record.status === 'not_accepted') return { status: 'not_sent', reasons: [{ code: 'not-accepted', message: 'Ineligible nominations are not notified.' }] };
  const nominee = directory.get(record.nomineeUpn);
  const manager = nominee ? directory.managerOf(nominee.id) : null;
  if (!manager) return { status: 'not_sent', reasons: [{ code: 'no-manager', message: 'The nominee has no manager in the directory.' }] };
  const r = checkRecipients([{ type: 'teamsUser', upn: manager.upn }], policy.outbound);
  const card = managerNotificationCard({ nominee, category: record.category, round, programme: policy.programme, programmeUrl });
  return { status: r.ok ? 'ready_to_send' : 'held', reasons: [], card, recipients: r };
}

/** Feedback to the nominator after a moderator returns a nomination. */
export function prepareNominatorFeedback(record, { reason, suggestion, policy = DEFAULT_POLICY }) {
  const r = checkRecipients([{ type: 'teamsUser', upn: record.nominatorUpn }], policy.outbound);
  return { status: r.ok ? 'ready_to_send' : 'held', message: nominatorFeedbackMessage({ record, reason, suggestion }), recipients: r };
}
