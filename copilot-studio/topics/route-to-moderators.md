# Topic: Route to moderators

Runs for each nomination the import flow or the API accepts (status `awaiting_moderation`). Usually event-triggered by the nomination row.

## Steps

1. **Read the record** from Dataverse: id, nominee team, category, queue, flag count. Not the text.
2. **Pick candidates.** From the panel, take the moderators with the fewest open items.
3. **Conflict check.** Call `checkConflict` for each candidate. Skip any who return a reason:

   | Code | Meaning |
   |---|---|
   | `moderator-is-nominee` | They are the nominee |
   | `moderator-is-nominator` | They wrote the nomination |
   | `same-team-as-nominee` | Same team as the nominee |
   | `manages-nominee` | They manage the nominee |
   | `not-on-panel` | Not on this round's panel |

4. **Assign two.** If fewer than two eligible moderators remain, assign none and tell the programme owner which nomination needs a moderator from outside the panel. Never assign a conflicted moderator to make up the number.
5. **Post the moderator card** (`moderatorCard` in [src/cards.js](../../src/cards.js)) to each moderator in a 1:1 chat. It carries the id, the nominee's team, category, queue and flag count, with a link to the queue. No nomination text in chat.
6. **Notify the manager** once, using `prepareManagerNotification`. The card says a team member was nominated, with category and round only. No text, no nominator, no flags. Skip it when the record is `not_accepted`.

## Notes

- The conflict check runs again when a moderator records a decision (`recordDecision`), so reassignment by hand cannot bypass it.
- Flagged nominations go to the `flagged_review` queue. Both moderators must acknowledge every flag before they can decide.
