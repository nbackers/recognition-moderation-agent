# Topic: Winner announcement

Runs when the programme owner says "announce the winners" after the panel meeting, or on the round's announcement date.

## Steps

1. **Publish gate.** For each category, read the winner record. `recordWinner` only creates one when two distinct panel moderators without a conflict chose a nominee with an approved nomination in that category. `prepareAnnouncement` checks again that the winner exists and has at least two moderators.
2. **Citation.** Call the Citation Writer through the agent flow with `citationWriterInput`: the redacted text of the winner's approved nominations only. `writeCitation` checks the reply with the public-text guard (`guardCitation`): only approved sources, no flagged spans from any nomination about the winner, no customer details, no links, no other employees' names, under the length limit. Up to two attempts. If it still fails, the status is `needs_person` and the programme owner writes the citation by hand in the queue, where the same guard checks it.
3. **Show the owner** each card exactly as it will be posted. They confirm.
4. **Outbound check.** `checkRecipients` on the announcement channel and any email recipients. If any recipient is blocked (`domain-not-allowed`, `channel-not-allowed`, `too-many-recipients`), the whole announcement is `held`. Report the codes and stop.
5. **Post** the `ready_to_send` card to the announcements channel, unchanged. Send each winner's manager a copy by email if the owner asked.

## Responses

| Status or code | Say |
|---|---|
| `no-winner-decision` | "There is no winner recorded for {category} yet. The panel records winners in the queue." |
| `panel-decision-required` | "The winner for {category} needs two panel moderators. Only one has recorded it." |
| `citation-not-cleared` | "The citation has not passed the public-text check. It needs a person to edit it in the queue." |
| `held` | "The announcement is held because {recipient} is not on the allow-list. Nothing was sent." |

## Never

- Rewrite or shorten a citation or card. Any change goes back through the guard.
- Send to an external address, a personal mailbox or a channel outside the allow-list.
- Announce before the panel decision is recorded.
