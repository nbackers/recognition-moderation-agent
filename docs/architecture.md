# Architecture

Last reviewed: December 2026. Product names and preview status change; check the current documentation.

## Logical view

```mermaid
flowchart LR
    subgraph work["Flow of work"]
        emp(["Employee"])
        mgr(["Manager"])
        mod(["Moderators"])
        own(["Programme owner"])
        ra["Recognition Assistant<br/><small>Microsoft 365 Copilot declarative agent</small>"]
        rc["Recognition Coordinator<br/><small>Copilot Studio agent, topics, agent flow</small>"]
        teams["Microsoft Teams<br/><small>Adaptive Cards, announcements channel</small>"]
    end

    subgraph core["Deterministic core · Node 20+ (hosted as the nominations API)"]
        intake["Intake<br/><small>csv.js, intake.js</small>"]
        elig["Eligibility<br/><small>eligibility.js</small>"]
        floors["Content floors<br/><small>content.js, fence.js</small>"]
        merge["Merge and route<br/><small>moderation.js, schema.js</small>"]
        dec["Decisions and conflicts<br/><small>decisions.js, conflict.js</small>"]
        guard["Public-text guard<br/><small>citation.js</small>"]
        out["Publish gate and allow-list<br/><small>publish.js, outbound.js, cards.js</small>"]
        fair["Fairness report<br/><small>fairness.js</small>"]
    end

    subgraph foundry["Microsoft Foundry Agent Service"]
        an["Moderation Analyst"]
        cw["Citation Writer"]
    end

    dv[("Dataverse<br/><small>round, nomination, flag,<br/>decision, award</small>")]
    sp[("SharePoint<br/><small>CSV import folder</small>")]

    emp --> ra -->|"findNominee, submitNomination"| intake
    own --> rc
    sp --> rc -->|CSV bytes| intake
    intake --> elig --> floors --> an --> merge
    merge --> dv
    mod -->|decide in the queue| dec --> dv
    dec --> cw --> guard --> out
    out --> teams
    teams --> mgr
    teams --> mod
    dv --> fair -->|getRoundSummary| ra

    style an fill:#0F6CBD,stroke:#0A4E8A,color:#fff
    style cw fill:#0F6CBD,stroke:#0A4E8A,color:#fff
    style ra fill:#0F6CBD,stroke:#0A4E8A,color:#fff
    style rc fill:#0F6CBD,stroke:#0A4E8A,color:#fff
    style intake fill:#742774,stroke:#4A184A,color:#fff
    style elig fill:#742774,stroke:#4A184A,color:#fff
    style floors fill:#742774,stroke:#4A184A,color:#fff
    style merge fill:#742774,stroke:#4A184A,color:#fff
    style dec fill:#742774,stroke:#4A184A,color:#fff
    style guard fill:#742774,stroke:#4A184A,color:#fff
    style out fill:#742774,stroke:#4A184A,color:#fff
    style fair fill:#742774,stroke:#4A184A,color:#fff
```

Blue is an agent. Purple is deterministic code with tests. The rule of the design: **agents propose, code checks,
people decide.**

| Component | Product | Responsibility | Never does |
|---|---|---|---|
| Recognition Assistant | Microsoft 365 Copilot declarative agent ([appPackage/](../appPackage/)) | Finds the nominee (People, `findNominee`), helps make the nomination specific, suggests a value, submits after an Adaptive Card confirmation, gives moderators an aggregate summary | Moderate, decide, read other people's nominations, submit for someone else |
| Recognition Coordinator | Copilot Studio agent ([copilot-studio/](../copilot-studio/)) | Opens rounds, runs the CSV import agent flow, reminders, routing to two moderators, the winner announcement | Approve, return, decline, pick a winner, clear a flag, edit a citation or card |
| Intake | `src/intake.js`, `src/csv.js` | UTF-8 decode (refuse anything else), RFC 4180 parse, field cleaning and limits, formula neutralisation, duplicates by round, nominator and nominee | Guess an encoding, drop a duplicate silently |
| Eligibility | `src/eligibility.js` | Self-nomination, active employees, nominee not on the panel, known category, round dates, one per nominator per category per round | Call a model |
| Content floors | `src/content.js`, `src/fence.js` | Flag health, personal, HR, customer data, profanity, inappropriate remarks, complaints about colleagues, instructions to the AI and spreadsheet formulas; mask customer data; fence the text | Reject or approve |
| Moderation Analyst | Foundry prompt agent, temperature 0, no tools | Value alignment, specificity 1 to 5, extra flags with quotes, an assessment of each code flag, a suggested citation, an advisory recommendation | Set a status, remove a flag |
| Merge and route | `src/moderation.js`, `src/schema.js` | Validate the reply, retry once, merge flags (add only), route to standard or flagged review | Route to approved or declined |
| Decisions and conflicts | `src/decisions.js`, `src/conflict.js` | Two agreeing moderators per nomination, reasons for return and decline, every flag acknowledged, conflict check on every decision, two unconflicted moderators per winner | Let one person decide alone |
| Citation Writer | Foundry prompt agent, temperature 0.3, no tools | Drafts the public citation from the redacted text of approved nominations | Publish |
| Public-text guard | `src/citation.js` | Rejects flagged spans (or four consecutive words of one), content floors, links, addresses, other employees' names, unapproved or unknown sources | Rewrite a citation |
| Publish gate and allow-list | `src/publish.js`, `src/outbound.js`, `src/cards.js` | Builds cards from chosen record fields; holds the whole send if any recipient is off the allow-list | Send: the flow sends only a `ready_to_send` plan |
| Fairness report | `src/fairness.js` | Aggregates by team, site, shift and role level against headcount; suppresses groups under 5; flags groups for the panel to look at | Use or accept sensitive attributes, show person-level rows, change a decision |

## The nomination lifecycle

Statuses come from `routeNomination` and `outcome` in the code. No model output sets any of them.

```mermaid
stateDiagram-v2
    [*] --> received
    received --> not_accepted: eligibility fails
    received --> awaiting_moderation: eligible (standard or flagged review)
    awaiting_moderation --> awaiting_second_moderator: one decision
    awaiting_second_moderator --> approved: two approve
    awaiting_second_moderator --> returned_to_nominator: two return
    awaiting_second_moderator --> declined: two decline
    awaiting_second_moderator --> panel_split: two disagree
    panel_split --> approved: a further moderator agrees with one side
    panel_split --> returned_to_nominator: a further moderator agrees with one side
    panel_split --> declined: a further moderator agrees with one side
    approved --> winner: two unconflicted panel moderators record the winner
    not_accepted --> [*]
    declined --> [*]
    returned_to_nominator --> [*]: nominator may edit and resubmit
```

`not_accepted`, `approved`, `returned_to_nominator` and `declined` are final: `recordDecision` refuses to change them
(`already-final`). Records are never mutated; every decision returns a new record.

## One nomination, end to end

```mermaid
sequenceDiagram
    autonumber
    actor N as Nominator
    participant RA as Recognition Assistant
    participant API as Nominations API (core)
    participant MA as Moderation Analyst
    participant DV as Dataverse
    participant RC as Recognition Coordinator
    actor M as Manager
    actor P as Two moderators

    N->>RA: "Nominate Alex for Customer First"
    RA->>API: findNominee (as N)
    API-->>RA: Matches with team and site, and whether each can be nominated
    RA-->>N: Which Alex? Then a draft without private details
    N->>RA: Confirms the Adaptive Card
    RA->>API: submitNomination (nominator taken from the token)
    API->>API: Intake, eligibility, content floors, mask and fence
    API->>MA: Fenced text, customer details masked, code flags
    MA-->>API: Strict JSON reading (validated, one retry)
    API->>API: Merge flags (add only) and route
    API->>DV: Nomination, flags, events
    API-->>RA: awaiting_moderation
    RC->>API: Conflict check for candidate moderators
    RC->>M: Card with team member, category and round only
    RC->>P: Card with id, team, category, queue and flag count
    P->>API: Decisions in the queue, every flag acknowledged
    API->>DV: Decision rows, outcome by two agreeing moderators
```

The nomination text never appears in a Teams card. A manager learns only that a team member was nominated, and only
for accepted nominations.

## The winner announcement

```mermaid
sequenceDiagram
    autonumber
    actor P as Two panel moderators
    participant API as Core
    participant CW as Citation Writer
    participant RC as Recognition Coordinator
    actor O as Programme owner
    participant T as Teams channel

    P->>API: recordWinner (category, nominee, two moderators)
    API->>API: Distinct, unconflicted, an approved nomination exists
    API->>CW: Redacted text of the approved nominations only
    CW-->>API: Citation and source ids (strict JSON)
    API->>API: guardCitation, approved sources, no flagged text, no other names
    alt guard fails twice
        API-->>O: needs_person, the owner writes the citation and the same guard checks it
    end
    RC->>API: prepareAnnouncement with recipients
    API->>API: Publish gate, then outbound allow-list
    API-->>RC: ready_to_send card, or held with reason codes
    RC-->>O: Shows the card exactly as it will be posted
    O->>RC: Confirms
    RC->>T: Posts the unchanged card
```

## Identity and trust boundaries

```mermaid
flowchart TB
    subgraph tenant["Microsoft Entra tenant"]
        user["Signed-in employee<br/><small>SSO, delegated scope</small>"]
        apiApp["Nominations API<br/><small>app registration, delegated scope only</small>"]
        apiMi["API managed identity<br/><small>user-assigned</small>"]
        csAgent["Recognition Coordinator<br/><small>Entra Agent ID (preview)</small>"]
        connRef["Flow connection references<br/><small>owned by the programme</small>"]
    end
    user -->|"on behalf of, via the plugin OAuth reference"| apiApp
    apiApp --> api["Nominations API"]
    api -->|managed identity| apiMi
    apiMi -->|"application user, least privilege"| dv[("Dataverse")]
    apiMi -->|"least project role, local auth disabled"| fdy["Foundry project"]
    csAgent -->|"end-user credentials for conversation tools"| api
    connRef -->|"Teams and Outlook connectors"| teams["Teams, Outlook"]
    api -.->|"ready_to_send plans only"| connRef
```

| Hop | Identity | Permission | Secret involved |
|---|---|---|---|
| Recognition Assistant to API | The signed-in employee, delegated | `${{AWARDS_API_SCOPE}}`; the API takes the nominator from the token | None in the repo; the OAuth reference is registered by the Agents Toolkit |
| Coordinator conversation tools to API | The signed-in owner or moderator | Authorised per call: a moderator sees only their own queue | None |
| API to Dataverse | User-assigned managed identity as an application user | A custom security role on the awards tables only | None |
| API to Foundry | The same managed identity | The least role that can invoke agents on the project (verify role names in your tenant) | None; local auth disabled |
| Flows to Teams and Outlook | Connection references owned by the programme | Post to the two allow-listed channels; send to `@contoso.com` | Held by the platform, never in this code |

The model never receives an identity it could use. Neither Foundry agent has a tool.

## Where data lives

| Data | Where | Who can read it |
|---|---|---|
| Nomination text and flags | Dataverse `cva_nomination`, `cva_flag` | Assigned moderators and the programme owner |
| Public preview (redacted) | Dataverse `cva_nomination` | The same, and the Citation Writer for approved nominations only |
| Decisions | Dataverse `cva_decision`, append only | Panel and programme owner; nominators see their own outcome and reason |
| Winner and citation | Dataverse `cva_award` | Everyone, once announced |
| Fairness aggregates | Computed from Dataverse at request time | Panel only (`getRoundSummary` returns 403 otherwise) |
| Agent calls | Foundry Agent Service | Per the service's data handling for your project |

See [dataverse/README.md](../dataverse/README.md) for the schema and audit approach.

## What changes in production

| Here | In production |
|---|---|
| The core runs in tests and in `scripts/` | Hosted as the nominations API (for example Azure Functions with a managed identity), calling the same modules |
| Agents are functions returning recorded replies | Foundry agent versions, called through the Responses API with an `agent_reference` and pinned with `AGENT_VERSIONS` |
| A directory fixture in `examples/directory.json` | A scheduled, read-only sync from the HR system of record |
| The moderation queue is a demo view | A custom app over Dataverse (for example a Power Apps code app) that calls `recordDecision` and shows flags, conflicts and the AI reading |
| Topics and flows described in markdown | Built in Copilot Studio and Power Automate in a Managed Environment |
