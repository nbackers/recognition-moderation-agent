# Topic: Open round

Plain-English design. Build it in Copilot Studio; nothing here is exported.

## Trigger

- The programme owner asks to open a round ("open the Q4 round, closing 12 December").
- Description for generative orchestration: "Opens a new Contoso Values Awards round with dates, categories and a moderation panel. Programme owners only."

## Inputs

| Variable | From | Notes |
|---|---|---|
| `roundName` | Owner | For example "Q4 2026" |
| `opensOn`, `closesOn` | Owner | `closesOn` after `opensOn`; moderation deadline defaults to 10 working days after close |
| `panel` | Owner, resolved to sign-in names | At least four people, so two can always be assigned without a conflict |
| `categories` | Defaults to the four values | Change only with a policy change |

## Steps

1. **Check the caller** is in the programme owner security group. If not, say only the People team can open rounds and stop.
2. **Resolve the panel** to sign-in names. Ask the owner to choose when a name is ambiguous.
3. **Check panel coverage.** Call the API's panel check, which runs `checkConflict` for every panel member against every team in the directory. If any team has fewer than two eligible moderators, show the team and suggest adding a moderator from elsewhere. Do not open the round until every team is covered.
4. **Confirm.** Show the round name, dates, categories and panel. Note that panel members cannot be nominated in this round.
5. **Save** the round row (status `open`).
6. **Announce** the round to the announcements channel through the outbound check, with a link to the Recognition Assistant and the programme's page on fairness and appeals ([docs/responsible-ai.md](../../docs/responsible-ai.md)).

## Never

- Open a round with a panel of fewer than four.
- Put a panel member's own team on their list without the conflict check.
