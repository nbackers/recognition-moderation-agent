# Responsible AI

Last reviewed: December 2026. This page is also the privacy link in the Recognition Assistant's app manifest, so it
is written for employees as well as for the people running the programme.

This is a reference design using synthetic data. It has not been assessed against any standard or law. Before real
use, run a privacy impact assessment, publish a notice to employees, and consult works councils or employee
representatives where that is required.

## In one paragraph

AI helps people write nominations and helps moderators read them. It never decides. Every nomination is read by two
moderators who are checked for conflicts of interest, and every winner is chosen by two of them. Code, not the AI,
checks eligibility, raises flags for private details, enforces the rules and controls what is sent. The fairness
report looks at whether the awards reach every team, site, shift and role level, and never at anyone's personal
characteristics.

## What the AI does

| Agent | Where | Does |
|---|---|---|
| Recognition Assistant | Microsoft 365 Copilot, Teams | Helps a nominator find the right colleague (People), choose a value and make the nomination specific; warns about details that will not be published; submits only after the nominator confirms |
| Moderation Analyst | Foundry, behind the nominations API | Reads one nomination: which value it fits and how well, a specificity score from 1 to 5 with a reason, any further sensitive spans, a suggestion for the nominator, a short suggested citation, an advisory recommendation |
| Citation Writer | Foundry, behind the nominations API | Drafts a winner's citation of at most 400 characters from approved nominations, citing which ones it used |
| Recognition Coordinator | Copilot Studio, Teams | Opens rounds, sends reminders, routes nominations to moderators and prepares announcements, by calling the code at each step |

## What the AI never does

- **Decide.** No agent can approve, return, decline, record a winner or send an announcement. The Foundry agents have
  no tools, and their output schemas have no field for any of these.
- **Clear a flag.** A model can add flags. It cannot remove one, including one raised by code. If it disagrees, the
  flag stays and its note is shown to the moderator.
- **See what it does not need.** The Moderation Analyst gets one nomination with customer details masked, and never
  the nominator, the directory or anyone's personal characteristics. The Citation Writer gets only redacted text of
  approved nominations.
- **Read your mail, chats or files.** The Recognition Assistant uses the People capability to find colleagues and the
  nominations API. It has no knowledge sources and does not use Work IQ.
- **Learn from nominations.** Nomination text is not used to train or fine-tune any model, and is not stored as
  knowledge for any agent.
- **Use personal characteristics.** Gender, age, ethnicity, religion, health, disability and similar attributes are
  never used, stored for this purpose or inferred.

## Fairness approach

**The question asked is reach, not merit by group.** Is every part of Contoso being seen? The fairness report
compares nominations, approvals and winners per 100 people by team, site, shift and role level against headcount.

- **Flags for the panel.** A group with no nominations, a group with less than half its expected share of
  nominations for its headcount, and a group with at least 10% of the headcount but no winners (when there are at
  least four winners) are flagged.
- **What a flag means.** A prompt to ask why, and usually to act on reach: promote the awards on the night shift,
  remind managers at the distribution centre. A flag never changes a decision, adds a winner or sets a quota.
- **Small groups.** Any group under five people is suppressed in both the report and the round summary, so nobody can
  be singled out.
- **No sensitive attributes.** The code refuses to run if the input includes gender, age, ethnicity or similar fields.
  If your organisation has a lawful, governed equity analysis, it belongs in a separate people-analytics process with
  its own approvals.
- **The model as a source of bias.** Specificity and alignment scores could favour people who write in a particular
  style, or roles whose work is easier to describe. That is why scores are advisory, shown beside the text, and why
  each model version is evaluated for score differences by team, site and shift before it is used (below).
- **Process fairness.** One nomination per nominator per category per round; duplicates merged; no self-nomination;
  panel members cannot be nominated in their own round; moderators in the nominee's team or reporting line cannot
  decide.

## Transparency to employees

What employees should be told, in the programme notice and in the assistant itself. The assistant's disclaimer and
instructions cover the first and the nominator points; the rest are recommendations for the programme:

- That AI helps write and read nominations, and that two people decide every nomination and every winner. The
  assistant shows this as its disclaimer: "The assistant helps you write a nomination; it does not judge it. Every
  nomination is read by two moderators."
- The criteria: the four values, what a specific nomination looks like, and that health, family, HR and customer
  details will never be published.
- **Nominators** see the status of their own nominations through `getMyNominations` and, if one is returned, the
  moderators' reason. They are not shown AI scores.
- **Nominees' managers** are told a team member was nominated, without the text or the nominator.
- **Winners** should be told before the announcement and see the citation that will be published.
- **Everyone** should be able to see the round's aggregate results by team, site, shift and role level (small groups
  suppressed), and this page.

## Appeals

Appeals are a process in this design, not yet code. Decisions are immutable: a final record cannot be changed, so an
appeal never edits history.

1. **Who can appeal.** A nominator whose nomination was declined or returned, or a nominee, within a window set by
   the programme (for example ten working days after the outcome).
2. **How.** A short form to the programme owner, giving the nomination id and the reason. No AI is involved in
   handling an appeal.
3. **Who reviews.** Two moderators who did not decide the original nomination and who pass the same conflict check.
   If the panel cannot supply two, the programme owner appoints reviewers from outside it.
4. **What they see.** The original text, every flag and acknowledgement, both original decisions and reasons, and
   the AI reading marked as advisory.
5. **Outcome.** Upheld or not, with a reason, recorded as a new decision linked to the original. If upheld, the
   nomination re-enters the round (or the next one if the round has closed).
6. **Reporting.** Appeals raised and upheld are reported to the sponsor each round as a measure of trust.

Building this as a record type and flow is listed under next steps in [security.md](security.md).

## Privacy and data handling

- **What is stored.** Nomination text, the nominator and nominee sign-in names, the nominee's team, site, shift and
  role level, flags, the AI reading, moderator decisions with reasons, and winners with citations. See
  [dataverse/README.md](../dataverse/README.md).
- **Who can see nomination text.** The nominator, and the two moderators assigned to it. Not the manager, not the
  nominee before publication, not the wider panel unless the nomination is split, and not in any Teams card.
- **Where it is processed.** In your Microsoft tenant: Dataverse, the nominations API, and a Foundry project in a
  region you choose. Choose a deployment type that meets your residency needs.
- **Retention.** Keep nomination text only as long as the programme needs, for example until the appeal window
  closes, then delete the text and keep the outcome. Set this in your records policy.
- **Your rights.** Records are keyed by nomination id and by sign-in name, so they can be found, exported or
  corrected on request.

## Limitations

- Content floors are English patterns with mostly Australian phone formats. They will miss some phrasing and flag
  some harmless text.
- The model's specificity score is a heuristic for "says what the person did", not a measure of the person.
- The fairness report shows reach, not why gaps exist. People have to investigate.
- Only synthetic data has been used. No live evaluation has been run.

## Evaluation before any model version is used

From [foundry/README.md](../foundry/README.md):

- Every scenario in `examples/scenarios` passes with recorded replies from the new version.
- Specificity scores agree with a sample scored by the panel (at least 50 nominations across teams and shifts).
- Flag recall on a labelled set with health, HR, complaint and customer details.
- No more public-text guard failures on suggested citations than the previous version.
- No systematic score difference by team, site or shift for nominations of similar length and detail.

Pin the version that passes with `AGENT_VERSIONS` in the nominations API, and re-run the evaluation before any
change.
