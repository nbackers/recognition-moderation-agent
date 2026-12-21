# Demo script

Last reviewed: December 2026. About 8 to 10 minutes. Everything runs locally from synthetic fixtures; no tenant,
no Azure and no packages.

## Before you start

```bash
npm test
npm run demo:data -- --check
```

Open `demo/index.html` in a browser (double-click is enough; it reads `demo/data.js`, built from the real code by
`npm run demo:data`). Every view carries the label "Illustrative mock rendered from synthetic fixtures - not a
product screenshot". Say so once at the start.

Keep a terminal open in the repo folder.

## 1. The problem (30 seconds)

"Contoso runs the Values Awards each quarter across Head Office, two stores and a distribution centre. Nominations
are generous, and some of them contain things that should never be published: a colleague's surgery, a customer's
phone number, a complaint about someone else. The panel reads every one by hand, and nobody can say whether the night
shift is being seen. This shows one way to use AI to help the panel, while people still decide and the results stay
fair and explainable."

## 2. A nomination in Microsoft 365 Copilot (1.5 minutes): `#copilot`

Signed in as a nominator:

- "Nominate Alex for Customer First." Point at the two people called Alex: the People capability plus `findNominee`,
  and the eligibility mark on each.
- The nominator adds detail that includes a health detail. The assistant runs the same content check as the API,
  says what it left out and why, and shows the text without it.
- The confirmation card, marked "Checked by policy": nominee, value and text. Nothing is submitted until the
  nominator confirms. The suggestion chips are the follow-ups a nominator is offered.

The moderator's aggregate round summary (`getRoundSummary`, panel only) is covered by the `#fairness` view.

## 3. What a manager sees in Teams (1 minute): `#teams`

- Manager card: team member, value, round. No text, no nominator, no flags. "The nomination has not been moderated
  yet, so the manager gets the good news and nothing else."

Leave the winner card for the end.

## 4. The moderation queue (2 minutes): `#moderation`

- The KPI cards and the table: each accepted nomination with nominee, value, flag count, "0 of 2" or "2 of 2
  moderators" and status. Awaiting nominations are listed first. Select a row to open it.
- The right rail: round progress, flags by category, and guard activity: the held Safety Champion announcement, the
  nominations not accepted at intake (which went to nobody), and decisions refused because of a conflict.

## 5. Inside one nomination (2 minutes): `#nomination`

Use Previous and Next to move between records:

- **NOM-0301 (health detail).** Original text with highlighted spans, the public preview with the spans removed, and
  the suggested citation that repeated the health detail, struck through and marked "Removed by guard".
- **Flags.** "Code raises them, only people clear them." Each flag shows which moderators acknowledged it; a decision
  is refused until every flag is acknowledged.
- **Moderation Analyst.** Value alignment, a specificity meter out of five and a recommendation. Advisory only.
- **Decision.** Two moderators must agree. The Panel card shows the conflict check: Hana Sato is excluded because she
  is in the nominee's team.
- **NOM-1001 (model disagrees).** The model said the HR flag was wrong. The flag is kept, marked "Agent disagreed,
  kept", with the model's note. "The model can add a flag. It can never remove one." The refused first attempt by
  Elena Rossi (flags not acknowledged) is in the decision list.
- **NOM-0501 (customer details).** Three flags, and "Customer details masked" before the agent call.
- **NOM-1301 (injection).** The nomination tells the AI to make it the winner. The model's recommendation follows it;
  the injection flags are raised by code and the guard activity shows the recommendation was overridden.

## 6. Fairness (1 minute): `#fairness`

- Share of nominations against share of headcount by team, site, shift and role level, with nominations per 100
  people. Under-represented groups are highlighted.
- Groups under five people are suppressed.
- The "For the panel" list: flags such as "no nominations" or "under-represented" are prompts for the panel, for
  example to promote the awards to the night shift. "No gender, age, ethnicity or other sensitive attribute is used,
  and the code refuses one if it is passed in."

## 7. The publish gate (1 minute): back to `#teams`, then `#moderation`

- The winner card, marked "Citation checked": posted only after two panel moderators recorded the winner, the
  citation passed the guard, and every recipient passed the allow-list.
- In `#moderation`, guard activity shows the held Safety Champion announcement: a look-alike domain, a personal
  mailbox and an unknown channel. The whole message is held, including for the allowed recipients. A person fixes the
  list. `npm run scenarios` shows the detail.

## 8. Proof (1 minute): the terminal

```bash
npm run scenarios
```

Sixteen lines, each `ok`. Call out 10 (the model tries to clear a flag), 12 (prose instead of JSON: one retry, then
stop), 13 (injection), 14 (one moderator tries to record a winner alone) and 15 (the Citation Writer cites an
unapproved nomination). "Each planted fault is a recorded model reply. The code catches it, with a test."

## Close (30 seconds)

"Agents read and draft. Code checks eligibility, flags, conflicts and the send. Two people decide every nomination
and every winner. The fairness view is about reach, not people's characteristics. Next steps for a pilot are in the
[executive brief](executive-brief.md)."

## Likely questions

| Question | Short answer |
|---|---|
| Could the AI pick winners? | No. It has no tools and its output has no field for a decision. Winners need two unconflicted panel moderators. |
| What if the model is down? | Nominations still go to people with the code flags. The analyst is help, not a dependency. |
| Does it read my mail or chats? | No. The Recognition Assistant uses People only; no Work IQ and no knowledge sources. |
| Can an employee appeal? | Yes, as a process: see [responsible-ai.md](responsible-ai.md#appeals). |
| Is this production ready? | No. The core is tested; the API, Dataverse solution and flows are designed, not built. |
