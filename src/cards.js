/**
 * Adaptive Card 1.5 payloads for Teams. Built from record fields chosen here, never from free
 * text the model wrote, except the winner citation after it has passed the public-text guard.
 *
 * The manager notification deliberately carries no nomination text, no nominator and no flags:
 * the nomination has not been moderated yet.
 */

const SCHEMA = 'http://adaptivecards.io/schemas/adaptive-card.json';
const card = (body, actions = []) => ({ type: 'AdaptiveCard', $schema: SCHEMA, version: '1.5', body, actions });
const text = (t, extra = {}) => ({ type: 'TextBlock', text: t, wrap: true, ...extra });

export function managerNotificationCard({ nominee, category, round, programme, programmeUrl }) {
  return card(
    [
      text(programme, { size: 'Small', isSubtle: true }),
      text('Someone in your team has been nominated', { weight: 'Bolder', size: 'Medium' }),
      {
        type: 'FactSet',
        facts: [
          { title: 'Team member', value: nominee.displayName },
          { title: 'Category', value: category },
          { title: 'Round', value: round.name },
        ],
      },
      text(
        'The nomination is with the moderation panel. What was written is shared only if it is approved and announced. Please keep this to yourself until then.',
        { size: 'Small', isSubtle: true },
      ),
    ],
    [{ type: 'Action.OpenUrl', title: 'About the awards', url: programmeUrl }],
  );
}

export function moderatorCard({ record, nominee, queueUrl }) {
  const cats = [...new Set((record.flags ?? []).map((f) => f.category.replace(/_/g, ' ')))];
  return card(
    [
      text('New nomination to moderate', { weight: 'Bolder', size: 'Medium' }),
      {
        type: 'FactSet',
        facts: [
          { title: 'Nomination', value: record.id },
          { title: 'Nominee team', value: nominee.team },
          { title: 'Category', value: record.category },
          { title: 'Queue', value: record.queue === 'flagged_review' ? 'Flagged review' : 'Standard review' },
          { title: 'Flags', value: cats.length ? `${record.flags.length} (${cats.join(', ')})` : 'None' },
          { title: 'AI reading', value: record.ai?.status === 'ok' ? 'Available' : 'Unavailable, moderate without it' },
        ],
      },
      text('Open the moderation queue to read the nomination. The text is not shown in chat.', { size: 'Small', isSubtle: true }),
    ],
    [{ type: 'Action.OpenUrl', title: 'Open in moderation queue', url: `${queueUrl}#${record.id}` }],
  );
}

export function winnerAnnouncementCard({ winner, nominee, citation, round, programme }) {
  return card([
    text(`${programme} · ${round.name}`, { size: 'Small', isSubtle: true }),
    text(winner.category, { weight: 'Bolder', size: 'Large', color: 'Accent' }),
    text(nominee.displayName, { weight: 'Bolder', size: 'Medium', spacing: 'None' }),
    text(`${nominee.team} · ${nominee.site}`, { isSubtle: true, spacing: 'None' }),
    text(citation),
    text(`Chosen by the moderation panel (${winner.moderatorUpns.length} moderators) from approved nominations.`, {
      size: 'Small',
      isSubtle: true,
    }),
  ]);
}

/** Plain message to a nominator when moderators return a nomination for editing. */
export function nominatorFeedbackMessage({ record, reason, suggestion }) {
  const lines = [
    `Your ${record.category} nomination (${record.id}) has been returned so you can strengthen it.`,
    `From the moderators: ${reason}`,
  ];
  if (suggestion) lines.push(`A suggestion: ${suggestion}`);
  lines.push('Edit and resubmit it from the Recognition Assistant before the round closes.');
  return lines.join('\n');
}
