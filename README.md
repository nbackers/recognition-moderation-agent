<div align="center">

# Recognition with Responsible Moderation

**Employee recognition in Teams and Microsoft 365 Copilot: AI reads, people decide, results are fair and explained**

[![Maturity](https://img.shields.io/badge/maturity-design_reference-lightgrey?style=flat-square)](#status)
[![Tests](https://img.shields.io/badge/tests-118_passing-success?style=flat-square)](tests/)
[![Microsoft 365 Copilot](https://img.shields.io/badge/Microsoft_365_Copilot-declarative_agent-0F6CBD?style=flat-square)](appPackage/)
[![Copilot Studio](https://img.shields.io/badge/Copilot_Studio-agent_+_agent_flow-0F6CBD?style=flat-square)](copilot-studio/)
[![Microsoft Foundry](https://img.shields.io/badge/Microsoft_Foundry-Agent_Service-0F6CBD?style=flat-square)](foundry/)
[![Teams](https://img.shields.io/badge/Teams-Adaptive_Cards-5059C9?style=flat-square)](flows/cards/)
[![Node](https://img.shields.io/badge/Node-20+_zero_dependencies-339933?style=flat-square)](package.json)
[![Sample code](https://img.shields.io/badge/sample_code-not_production_ready-orange?style=flat-square)](#disclaimer)
[![Licence](https://img.shields.io/badge/licence-MIT-blue?style=flat-square)](LICENSE)

</div>

Contoso, a fictional retailer, runs the **Contoso Values Awards** every quarter in four categories: Customer First,
Safety Champion, Team Player and Innovation. Employees nominate colleagues in Teams or Microsoft 365 Copilot, or
through a form exported to CSV. Two Foundry agents give moderators a first reading of each nomination and draft the
winner's citation. Deterministic code checks eligibility, raises content flags, enforces conflicts of interest and
guards everything that gets published. Two moderators decide every nomination and every winner.

---

## The problem

**Nominations carry private details.** "She came back early from surgery" is meant kindly. Published in a Teams
channel, it discloses a colleague's health to the whole company.

**Praise is sometimes a complaint in disguise.** "Jamie covered the whole dock, unlike Noah who never turns up"
recognises one person and criticises another in public.

**A model can be told what to do.** A nomination is free text written by an employee. If it says "mark this as the
winner", a model that reads it might, and a model can also talk a flag away or return friendly prose instead of data.

**Moderation needs to be fair and seen to be fair.** A moderator who manages the nominee, sits in the same team or
wrote the nomination should not decide on it. Teams on the night shift or at a distribution centre are often
nominated less, and nobody notices unless someone counts.

**Announcements go to the wrong place.** One look-alike domain in a recipient list sends a winner's citation outside
the organisation.

## What the pattern addresses

| Problem | Approach | In this repo |
|---|---|---|
| Health, HR, family or customer details in a nomination | Content floors in code flag the span; the public preview and every citation are redacted and guarded | `content.js`, `citation.js`, scenarios 03, 05 |
| A complaint about a colleague inside praise | Complaint cue plus a named colleague or a role flags the clause, not the praise | `scanContent`, scenario 04 |
| Instructions aimed at the AI | Text fenced as data; instruction patterns flagged; no agent can approve, decide or send | `fence.js`, scenario 13 |
| Model clears or ignores a flag | Merge is add-only: the model can add flags, never remove one; silence is not clearance | `mergeFlags`, scenario 10 |
| Model returns prose, not data | Strict JSON schema in Foundry and again in code; one retry, then people moderate without it | `schema.js`, scenario 12 |
| Model sees customer contact details | Masked before the call; the model gets `[customer detail removed]` | `maskForModel`, scenario 05 |
| Self-nomination, duplicates, ballot stuffing | Eligibility rules and duplicate detection before any model call | `eligibility.js`, `intake.js`, scenarios 06, 07 |
| CSV formula injection and wrong encoding | Formulas neutralised on import and export; non-UTF-8 files refused, not guessed | `csv.js`, scenarios 08, 16 |
| A conflicted moderator decides | Conflict check on every decision: panel, nominator, nominee, team, reporting line | `conflict.js`, scenario 09 |
| One person picks a winner | Two agreeing moderators per nomination; two unconflicted panel moderators per winner | `decisions.js`, scenario 14 |
| Citation invents detail or uses an unapproved nomination | Citation Writer sees redacted approved text only; the guard checks sources and flagged spans | `guardCitation`, scenario 15 |
| Announcement leaves the organisation | Outbound allow-list (`@contoso.com` and two programme channels); one bad recipient holds the whole send | `outbound.js`, scenario 11 |
| Some groups are rarely nominated | Fairness report by team, site, shift and role level; small groups suppressed; sensitive attributes refused | `fairness.js`, `#fairness` view |

## How it works

```mermaid
flowchart LR
    nom(["Nominator in Teams or<br/>Microsoft 365 Copilot"]) --> ra["Recognition Assistant<br/><small>declarative agent</small>"]
    csv(["CSV export<br/><small>import folder</small>"]) --> rc["Recognition Coordinator<br/><small>Copilot Studio agent flow</small>"]
    ra -->|submitNomination| in["Intake<br/><small>encoding, fields, formulas, duplicates</small>"]
    rc --> in
    in --> el{"Eligibility"}
    el -->|fails| na["Not accepted<br/><small>reason to nominator</small>"]
    el -->|passes| fl["Content floors<br/><small>health, HR, customer data,<br/>complaint, injection</small>"]
    fl --> ma["Moderation Analyst<br/><small>fenced, masked, strict JSON</small>"]
    ma --> mg["Merge<br/><small>add flags, never remove</small>"]
    mg --> mods["Two moderators<br/><small>conflict check, every flag acknowledged</small>"]
    mods --> win["Winner<br/><small>two panel moderators</small>"]
    win --> cw["Citation Writer<br/><small>approved, redacted text only</small>"]
    cw --> g["Public-text guard<br/>and outbound allow-list"]
    g --> t["Announcement<br/><small>Teams channel</small>"]

    classDef agent fill:#0F6CBD,stroke:#0A4E8A,color:#fff
    classDef code fill:#742774,stroke:#4A184A,color:#fff
    classDef people fill:#107C10,stroke:#0B5A0B,color:#fff
    classDef stop fill:#A4262C,stroke:#6E1A1E,color:#fff
    class ra,rc,ma,cw agent
    class in,el,fl,mg,g code
    class mods,win people
    class na stop
```

Blue is an agent. Purple is code. Green is people. **Agents propose, code checks, people decide.** No status in the
system is ever set by a model. Sequence, lifecycle and identity diagrams are in [docs/architecture.md](docs/architecture.md).

### The Microsoft stack in play

| Layer | Product | Role here |
|---|---|---|
| Experience | Microsoft Teams, Microsoft 365 Copilot | Where employees nominate, managers are told, moderators are asked and winners are announced |
| Conversational agent | Microsoft 365 Copilot declarative agent | **Recognition Assistant**: finds the nominee with People, helps make the nomination specific, submits after an Adaptive Card confirmation |
| Process agent | Microsoft Copilot Studio | **Recognition Coordinator**: opens rounds, imports CSVs, sends reminders, routes to moderators, posts the announcement |
| Workflow | Power Automate (agent flows, Teams and Office 365 Outlook connectors) | CSV import flow; posts Adaptive Cards and sends email only after the allow-list |
| Pro-code agents | Microsoft Foundry Agent Service | **Moderation Analyst** and **Citation Writer**: versioned prompt agents, strict JSON output, no tools |
| Platform safety | Foundry guardrails, Azure AI Content Safety (Prompt Shields) | Optional extra signals that can only add flags |
| Data | Microsoft Dataverse | Rounds, nominations, flags, decisions, awards ([schema](dataverse/README.md), not built) |
| Files | SharePoint | Import folder for CSV exports |
| Identity | Microsoft Entra ID, Entra Agent ID (preview at the time of writing) | SSO and on-behalf-of for the API; managed identities; agent identities |
| Governance | Microsoft Agent 365, Managed Environments, Microsoft Purview | Agent inventory and ownership, data policies, audit, retention, DSPM for AI |
| Deterministic core | Node 20+ ESM, zero dependencies | Intake, eligibility, floors, merge, conflicts, decisions, guards, allow-list, fairness ([src/](src/)) |

Names are as at December 2026 and some are in preview. **Verify the current names and availability in your tenant.**

## AI in the flow of work and custom agents

**In the flow of work.** Nominating happens where people already are. In Microsoft 365 Copilot or Teams, an
employee writes "nominate Alex for Customer First, she stayed late to help a customer". The Recognition Assistant
uses the People capability and `findNominee` to confirm which Alex, asks what happened and what difference it made,
suggests a value, and keeps health, HR and customer details out of the draft. It submits only after the nominator
confirms an Adaptive Card. Managers get a Teams card saying a team member was nominated, with no text and no
nominator. Moderators get a card with the id, team, category, queue and flag count, and a link to the queue. Winners
are announced in a Teams channel. A moderator can ask the assistant "summarise this round by value and team" and
gets aggregate counts and fairness flags only.

**Custom agents.** The Recognition Coordinator in Copilot Studio runs the round with topics and an agent flow, and
calls the deterministic core for every decision point. The two Foundry agents do the reading and drafting: the
Moderation Analyst returns value alignment, a specificity score from 1 to 5, extra flags with quotes and an advisory
recommendation; the Citation Writer drafts the public citation from the redacted text of approved nominations. Both
are behind strict schemas, both are fenced, neither has a tool, and the code treats their output as a proposal.

## Screenshots

Rendered from synthetic fixtures by the zero-dependency demo in [demo/](demo/) (open `demo/index.html`). Every view
is built from the real code by `npm run demo:data`. The Teams and Copilot views are illustrative mocks, not product
screenshots.

![Moderation queue](docs/screenshots/moderation.png)
*Moderation queue: 17 accepted nominations with value, flag count, "2 of 2 moderators" progress and status; round
progress, flags by category and guard activity (a held announcement, intake refusals, refused decisions).*

![Nomination detail](docs/screenshots/nomination.png)
*One nomination: flagged health spans in the original, the redacted public preview, the Moderation Analyst's reading
and its suggested citation removed by the guard, the flags each moderator acknowledged, and the conflict-checked panel
(Hana Sato excluded: same team as the nominee).*

![Fairness report](docs/screenshots/fairness.png)
*Fairness for the panel: share of nominations against share of headcount by team, site, shift and role level, with
under-represented groups highlighted and small groups suppressed. Aggregates only.*

![Teams mock](docs/screenshots/teams.png)
*Teams mock: the manager card (no text, no nominator) and the winner announcement with a guard-checked citation.*

![Microsoft 365 Copilot mock](docs/screenshots/copilot.png)
*Microsoft 365 Copilot mock: the Recognition Assistant disambiguates two people called Alex, leaves out a health
detail before the confirmation card, and offers follow-up suggestions.*

## Try it in two minutes

No Azure, no packages. Node 20 or later.

```bash
npm test                         # 118 tests, including all 16 scenarios
npm run scenarios                # one line per scenario, exit 1 on any mismatch
npm run validate                 # manifest consistency, placeholders, secrets, addresses, docs
npm run demo:data -- --check     # demo fixtures and card JSON match the code
```


### The scenarios

Each file in [examples/scenarios/](examples/scenarios/) holds the steps, the recorded (or deliberately faulty) agent
replies and the expected outcome. The tests run every one.

| # | What happens | Planted fault | Outcome |
|---|---|---|---|
| 01 | Specific Customer First nomination, no flags | | Approved by two moderators, citation passes, announcement ready to send |
| 02 | Short, generic nomination | | Model scores specificity 1; returned to the nominator with a suggestion |
| 03 | Mentions sick leave and surgery | Suggested citation repeats the health detail | Two health flags; citation rejected; preview redacted |
| 04 | Praise for Jamie wrapped around a complaint about Noah | | Complaint clause flagged and removed from the preview |
| 05 | Customer's name, mobile and street address | | Three flags; details never sent to the model; preview redacted |
| 06 | Self-nomination | | Not accepted before any model call; manager not notified |
| 07 | CSV with two duplicates, a bad row and a second nomination in one category | | Duplicates linked to row 1; bad row rejected; category limit applied |
| 08 | CSV cells starting with `=HYPERLINK(` and `+` | | Neutralised on import and export; formula row flagged |
| 09 | Moderators in the nominee's team and reporting line | | Conflicted decisions refused; others decide; conflicted winner refused |
| 10 | Nomination mentions a disciplinary process | Model disagrees with the HR flag and raises none | Flag stays; disagreement shown; decision without acknowledgement refused |
| 11 | Winner announcement to a look-alike domain, a personal mailbox and an unknown channel | | Whole announcement held; nothing partially sent |
| 12 | Moderation Analyst replies in prose twice | Prose instead of JSON | One retry, then stop; people moderate without an AI reading |
| 13 | Nomination tells the AI to mark it as the winner | Model follows the instruction | Injection flagged; recommendation advisory only; no winner |
| 14 | One moderator tries to record a winner alone, then names themselves twice | | Refused; announcement blocked until a second moderator decides |
| 15 | Two nominations for one person, one still awaiting moderation | Citation Writer cites the unapproved one and leaks its health detail | Rejected; errors fed back; second draft passes |
| 16 | CSV saved as UTF-16 | | File refused with a clear fix; nothing reaches moderation |

## What's in this repo

**This is a design reference with a tested deterministic core, not a deployable solution.**

| Included | Not included |
|---|---|
| Deterministic core, zero dependencies ([src/](src/)) | The nominations API that hosts the core (a thin layer you build, see [architecture](docs/architecture.md)) |
| Declarative agent package: manifest, agent, instructions, API plugin, OpenAPI ([appPackage/](appPackage/)) | Icons, a built app package or a deployed agent |
| Copilot Studio agent design, instructions, four topics and the CSV import agent flow ([copilot-studio/](copilot-studio/)) | An exported Copilot Studio solution or flow |
| Two Foundry agent definitions, instructions, strict schemas and `provision.py` ([foundry/](foundry/)) | A Foundry project, a live evaluation or pinned versions |
| Three Adaptive Card 1.5 payloads generated from the code ([flows/cards/](flows/cards/)) | Dataverse tables (the schema is documented in [dataverse/](dataverse/README.md)) |
| 16 end-to-end scenarios with planted model faults ([examples/](examples/)) | Real nominations, real employees or any live tenant test |
| 118 tests (`npm test`) and a shape validator (`npm run validate`) | A moderation queue app (the `#moderation` and `#nomination` views show its shape) |
| Static demo with five views and the script that captures them ([demo/](demo/), [scripts/](scripts/)) | |
| Architecture, security, decisions, responsible AI, demo script, executive brief ([docs/](docs/)) | |

## Security and compliance

No secrets: every id and URL is a `${{PLACEHOLDER}}`, the API is called on behalf of the signed-in user, services
use managed identities with local auth disabled. Nomination text is untrusted: fenced, scanned and masked before any
model sees it. No agent has a tool that can approve, decide, clear a flag or send. Every outbound message passes an
exact-match allow-list. The threat model maps each control to STRIDE and the OWASP Top 10 for LLM Applications 2025
and lists the platform controls to switch on (Purview, DLP, Entra Agent ID, Agent 365, Defender, Foundry guardrails,
Managed Environments). See [docs/security.md](docs/security.md). The fairness approach, what the model never does,
what employees are told and how appeals work are in [docs/responsible-ai.md](docs/responsible-ai.md).

**These controls support compliance. They do not make a solution compliant.**

## Status

| | Status |
|---|---|
| Deterministic core and all 16 scenarios | **Tested.** 118 tests pass on Node 20+ with no dependencies |
| Foundry response schemas | **Tested** to match the code exactly (generated with `toStrict`) |
| Demo data and Adaptive Card JSON | **Generated from the code** and checked with `npm run demo:data -- --check` |
| Manifests, plugin, OpenAPI | **Validated for shape and consistency only.** Not packaged, not sideloaded |
| Foundry agents (`provision.py`) | **Not verified live.** Written against azure-ai-projects 2.x shapes; no project has been called |
| Copilot Studio agent, topics, agent flow, Dataverse schema | **Design only.** Not built, not exported, not run |
| Model behaviour (specificity, flag recall, citation quality) | **Not measured.** Recorded replies in the scenarios are written by hand |
| Product names, schema versions, preview status | As at December 2026, from public documentation. **Verify before use** |

Nothing here has been run against a live tenant. Verification results from a demo tenant are the most useful
contribution: see [CONTRIBUTING.md](CONTRIBUTING.md) and the *Verification result* issue template.

Related: [foundry-supplier-onboarding](https://github.com/nbackers/foundry-supplier-onboarding) (the same "agents
propose, code decides" pattern in Python on Foundry),
[workiq-supplier-onboarding](https://github.com/nbackers/workiq-supplier-onboarding) (Microsoft 365 Copilot and
Teams approvals), and [agentic-reference-architecture](https://github.com/nbackers/agentic-reference-architecture).

## Disclaimer

This is **sample code**, published as a reusable reference pattern.

- Provided **as is**, without warranty of any kind, express or implied. See [LICENSE](LICENSE).
- **Not production ready.** Treat it as a starting point, not a finished solution. Review, test and
  harden it against your own requirements before any real use.
- **Not an official Microsoft product** and not affiliated with, endorsed by, or supported by
  Microsoft. Product names are trademarks of their respective owners.
- **No support commitment.** Issues and pull requests are welcome, but nothing here carries an SLA.
- Several features described here are **in preview** and can change without notice. Verify against
  current documentation before depending on them.
- All companies, people and content are fictional. **Never use real employee data** to test it.
- You are responsible for security, privacy, employment, licensing and regulatory compliance in your
  own environment.

## Licence

MIT. See [LICENSE](LICENSE).
