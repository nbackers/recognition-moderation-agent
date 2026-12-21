# Executive brief: Recognition with Responsible Moderation

Last reviewed: December 2026. One page for the programme sponsor, People leadership and the risk owner.

## The outcome

More colleagues recognised, faster, across every site and shift, with no private detail ever published and every
result explainable. For the Contoso Values Awards (Customer First, Safety Champion, Team Player, Innovation), that
means a nomination takes a minute in Teams or Microsoft 365 Copilot, a moderator spends their time on judgement
rather than spotting phone numbers, and the panel can see who the programme is not reaching.

## What to measure

| Measure | Why |
|---|---|
| Nominations per 100 people, by team, site, shift and role level | Reach; the gaps are the point |
| Time from submission to two moderator decisions | Moderator effort and nominee experience |
| Share returned to the nominator, and resubmitted | Whether the suggestions help people write better nominations |
| Flags raised by code, model and platform; flags a moderator judged wrong | Floor quality and false positive cost |
| Private details found after publication | Target zero; any one is an incident |
| Moderator agreement and panel splits | Consistency of decisions |
| Appeals raised and upheld | Trust in the process |

## How it works

1. A colleague nominates in the **Recognition Assistant** (a Microsoft 365 Copilot agent) or a CSV is imported. The
   nominator confirms before anything is submitted.
2. **Code** checks eligibility (no self-nomination, one per category per round, nominee not on the panel) and scans
   for health, HR, personal and customer details, complaints and instructions to the AI.
3. A **Foundry agent** reads the masked text: value alignment, how specific it is, any further flags, a suggested
   citation. It can add flags but never remove one, and it decides nothing.
4. **Two moderators**, checked for conflicts of interest, approve, return or decline. Every flag must be
   acknowledged. The nominee's manager is told only that a nomination arrived.
5. Two panel moderators record each winner. A second agent drafts the citation from approved nominations only;
   code checks it and a person confirms it. The announcement goes only to allow-listed Contoso recipients.
6. A **fairness report** shows reach by team, site, shift and role level, never by personal characteristics.

## Risks and controls

| Risk | Control |
|---|---|
| A private detail is published | Code floors, model and platform flags; redacted previews; a public-text guard on every citation; two people read every nomination |
| The AI decides or is manipulated | No tools, no decision fields; every decision and winner needs two people; instructions in nominations are flagged |
| Bias against some groups | Advisory scores only; reach monitored by group; evaluation by team, site and shift before each model version is used |
| A conflicted or lone moderator | Conflict check at every decision; two agreeing moderators; two for each winner |
| Something sent outside Contoso | Exact-match allow-list; the whole message is held on any failure |
| Low trust from employees | Published criteria, a notice to employees about the AI's role, appeals to moderators not involved originally |

Details: [security.md](security.md), [responsible-ai.md](responsible-ai.md).

## Staged rollout

| Stage | Scope | Exit criteria |
|---|---|---|
| 0. Prepare | Privacy impact assessment, employee notice, works council or representative consultation where required, a labelled evaluation set | Approved notice and assessment; evaluation targets met |
| 1. Shadow | One quarter's round moderated as today, with the AI reading shown to moderators only | Flag recall and false positive rate acceptable; no score gap between teams or shifts beyond the agreed tolerance |
| 2. Pilot | One site, live nominations through the assistant and the queue | Moderator time down; no private detail published; appeal process used and working |
| 3. Expand | All sites and shifts | Measures above stable for two rounds |

## Cost drivers

No prices here; they vary by agreement and region. The drivers are:

- Microsoft 365 Copilot licences, or Copilot Studio message capacity for users without one.
- Copilot Studio capacity for the Coordinator's topics and agent flows.
- Foundry model tokens: two short calls per nomination at most, plus one per winner citation.
- Dataverse storage (small: text and records) and Power Platform environment capacity.
- Hosting for the nominations API.
- People time: moderators, the programme owner, and an owner for each agent.

## The decision needed

Approve stage 0 and stage 1: a privacy impact assessment and employee notice, a labelled evaluation set from a past
round, and one shadow round with the AI reading visible to moderators only, owned by the programme owner with a named
risk owner. No employee-facing change happens until stage 1 has been reviewed.
