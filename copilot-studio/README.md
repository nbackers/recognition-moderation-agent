# Copilot Studio: Recognition Coordinator

The Recognition Assistant in [appPackage/](../appPackage/) helps one person write one nomination. This Copilot Studio agent **runs the round**: it opens and closes rounds, imports CSV exports, sends reminders, routes nominations to moderators, posts Adaptive Cards, and sends the winner announcement once the panel has decided.

> **Not built or exported here.** This is a design you build in Copilot Studio. Feature names, settings labels and preview status are as at December 2026 and change often. **Verify the current names in your tenant.** Nothing here has been run against a live tenant.

| File | Purpose |
|---|---|
| [agent-instructions.md](agent-instructions.md) | The agent's instructions, to paste into the Instructions field |
| [topics/open-round.md](topics/open-round.md) | Open a round: dates, panel, conflict check of the panel |
| [topics/reminders.md](topics/reminders.md) | Scheduled reminders to nominate and to moderate |
| [topics/route-to-moderators.md](topics/route-to-moderators.md) | Send each nomination to two eligible moderators |
| [topics/winner-announcement.md](topics/winner-announcement.md) | Publish gate, citation, allow-listed announcement |
| [agent-flows/csv-import.md](agent-flows/csv-import.md) | Agent flow for a CSV export: decode, validate, dedupe, moderate |

## Who talks to it

| Person | Asks |
|---|---|
| Programme owner (People team) | "Open the Q4 round, closing 12 December, panel is Elena, Mateo, Hana and Leo." "Import this CSV." "Where are we?" |
| Moderator | "What's waiting for me?" "Summarise this round by value and team." |
| Nobody else | Employees use the Recognition Assistant. The Coordinator is shared with the programme security group only. |

## What code decides, what the agent does

The agent orchestrates. It does not decide. Every decision point calls the deterministic core (hosted as the nominations API or an Azure Function, see [docs/architecture.md](../docs/architecture.md)) and acts on the result:

| Step | Code | Agent |
|---|---|---|
| Import | `importCsv`: encoding, schema, max lengths, formula neutralisation, dedupe of nominee, nominator and round | Reports the summary to the programme owner |
| Eligibility | `applyEligibility`: self-nomination, active, panel, one per category | Explains the reasons; never overrides |
| Moderation reading | `moderateNomination`: code flags first, then the Moderation Analyst, then merge | Nothing: this runs inside the flow |
| Assignment | `checkConflict` for every moderator | Picks two moderators the code allows, posts the card |
| Decision | `recordDecision`: two moderators, flags acknowledged, reasons | Nothing: moderators decide in the queue |
| Announcement | `prepareAnnouncement`: publish gate, public-text guard, outbound allow-list | Posts only a `ready_to_send` card, unchanged |

## Tools and connections

| Tool | Type | Credentials |
|---|---|---|
| Nominations API | Custom connector over [openapi.yaml](../appPackage/openapi.yaml) plus admin operations, Entra OAuth | End user |
| CSV import | Agent flow ([agent-flows/csv-import.md](agent-flows/csv-import.md)) | Flow connection references |
| Post Adaptive Card | Power Automate: Microsoft Teams connector, post card in chat or channel | Flow connection reference (a service account or the flow bot) |
| Send email | Office 365 Outlook connector, behind the outbound allow-list | Flow connection reference |
| Moderation Analyst, Citation Writer | Called from the agent flow (HTTP with Entra, or the Foundry connector where available), never from the conversation | Managed identity |

No knowledge sources. The agent has no reason to search SharePoint or the web, and nomination text is never used as knowledge.

## Authentication

- **Authenticate with Microsoft** (Entra ID). Users must sign in. No anonymous channel.
- Conversational tools use **end-user credentials**. A moderator asking "what's waiting for me?" sees only their own queue because the API authorises them.
- Flows that post cards or send email use a connection reference owned by the programme, and only send what `prepareAnnouncement`, `prepareManagerNotification` or `moderatorCard` produced.

## Triggers

- **Conversational**: the programme owner or a moderator in Teams or Microsoft 365 Copilot.
- **Scheduled**: reminders and the round-close step ([topics/reminders.md](topics/reminders.md)).
- **Event**: a CSV is dropped in the round's import folder, or a nomination row changes status. Autonomous triggers (preview at the time of writing in some regions) have no signed-in user, so they only call the deterministic core and post its output.

## Publish channels

- **Microsoft Teams** and **Microsoft 365 Copilot** only, shared with the programme security group.
- Do not publish to a public website or anonymous channels. Block them in environment DLP.

## Agent identity and governance

- **Microsoft Entra Agent ID** (preview at the time of writing): register the agent with an accountable owner and sponsor so it can be covered by access reviews and Conditional Access for agents where available.
- **Microsoft Agent 365**: inventory and observe the agent alongside other agents. Check availability and licensing for your tenant.
- Run it in a **Managed Environment** with a data policy that allows only Dataverse, Microsoft Teams, Office 365 Outlook, the nominations API connector and the Foundry call; blocks generic HTTP unless approved; and requires authentication. Verify the current settings in the Power Platform admin centre.

## Licensing

Copilot Studio usage is metered in Copilot credits. Check current licensing terms; no prices are given here on purpose.
