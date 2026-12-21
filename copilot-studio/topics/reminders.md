# Topic: Reminders

Scheduled, autonomous. No signed-in user, so it uses only round metadata and counts.

## Schedule

| When | To | Message |
|---|---|---|
| Round opens + 7 days | Announcements channel | "Nominations for the Contoso Values Awards close on {closesOn}. Use the Recognition Assistant in Teams or Microsoft 365 Copilot." |
| 3 days before close | Announcements channel | Same, with "3 days left". |
| 3 days before close | Managers of teams the fairness report flags as `never-nominated` or `under-represented` | "Nominations from your area are lower than its size suggests. If someone has done something worth recognising, now is a good time." No names, no counts below the suppression size. |
| Daily during moderation | Each moderator with items in their queue | "You have {n} nominations waiting, oldest {days} days." Count only. |
| Moderation deadline - 2 days | Programme owner | Nominations not yet decided by two moderators, by count. |

## Steps

1. Read the round row and the queue counts from the API.
2. Build the message from the template above. Never include nomination text, nominee or nominator names.
3. Check every recipient with `checkRecipients`. Drop nothing silently: if any recipient is blocked, hold the whole send and tell the programme owner.
4. Post.

## Notes

- The manager nudge is about reach, not about any individual. It is driven by aggregate fairness flags only, with the same small-group suppression as the dashboard.
- Reminders stop when the round closes or moderation completes.
