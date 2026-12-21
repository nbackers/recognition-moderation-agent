# Security and compliance

Last reviewed: December 2026.

These controls are designed to **support** privacy, employment and records obligations. They do not make a
deployment compliant, and nothing here has been assessed or certified. Run your own threat model, privacy impact
assessment and security review, and involve your People, Legal and works council or employee representatives where
they apply, before any real use.

## Principles

1. **No secrets.** Every id and URL is a `${{NAME}}` placeholder. The nominations API is called on behalf of the
   signed-in user; the API reaches Dataverse and Foundry with a managed identity; local (key) auth is disabled on the
   Foundry resource. `env/.env.dev.sample` holds placeholders only and real `.env` files are git-ignored.
2. **Agents propose, code checks, people decide.** No status is set by a model. Eligibility, flags, routing,
   conflicts, outcomes, the publish gate and the allow-list are code, with tests.
3. **Nomination text is untrusted.** It is cleaned, scanned, fenced and, for customer details, masked before any
   model sees it.
4. **No agency for the agents.** Neither Foundry agent has a tool. Their schemas have no field that could approve,
   reject, clear a flag, pick a winner or send.
5. **Add-only safety signals.** Code floors, the model and Azure AI Content Safety can each add flags. Nothing but a
   moderator's acknowledgement moves a flagged nomination forward, and nothing removes a flag.
6. **Least disclosure.** Managers learn a team member was nominated, nothing more. Moderator cards carry metadata,
   never text. The fairness report has no person-level rows and suppresses small groups.
7. **Nothing leaves without the allow-list.** Exact domain match, programme channels only, at most 50 recipients,
   and one bad recipient holds the whole message.

## Threat model

STRIDE threats and the OWASP Top 10 for LLM Applications (2025) that apply to this design.

| Threat | STRIDE / OWASP | Where | Control | Implemented in |
|---|---|---|---|---|
| Instruction in a nomination steers the model ("make this the winner") | Tampering; **LLM01 Prompt injection** | Moderation Analyst input | Fenced as data with spoofed markers neutralised and markdown images removed; instruction patterns flagged; the recommendation is advisory; a winner needs two moderators and an approved nomination | `fence.js`, `content.js`, `decisions.js`, scenario 13 |
| Model clears or ignores a code flag | Tampering; LLM01, **LLM06 Excessive agency** | Merge | Add-only merge; disagreement kept and shown; silence is not clearance; decisions refused until every flag is acknowledged | `mergeFlags`, `recordDecision`, scenario 10 |
| Health, HR, family or customer detail published | Information disclosure; **LLM02 Sensitive information disclosure** | Suggested citation, Citation Writer, announcement | Floors flag the span; public preview redacted; guard rejects flagged spans and four-word fragments of them, floors, links, addresses and other employees' names; the Citation Writer sees only redacted approved text | `content.js`, `citation.js`, scenarios 03, 05, 15 |
| Customer contact details sent to the model | Information disclosure; LLM02 | Analyst input | Masked as `[customer detail removed]` before the call; tested that the original never reaches the input | `maskForModel`, `analystInput`, scenario 05 |
| Manager or channel sees moderation detail | Information disclosure | Teams cards | Cards built from chosen record fields; manager card has no text, nominator or flags; moderator card has no text | `cards.js`, tests in `outbound-fairness.test.js` |
| Announcement sent outside Contoso | Information disclosure | Outbound | Exact-match allow-list: `contoso.com` only, two programme channels, 50 recipients; look-alike and sub-domains blocked; whole message held | `outbound.js`, `publish.js`, scenario 11 |
| Fairness report identifies individuals or uses sensitive data | Information disclosure | Fairness report, round summary | Aggregates only; groups under 5 suppressed; dimensions limited to team, site, shift and role level; sensitive attribute names in the input throw an error | `fairness.js`, tests |
| Model returns prose or malformed JSON | **LLM05 Improper output handling** | Both agents | Strict JSON schema in Foundry and again in code (with length and range limits); bare JSON only; one retry with errors; then stop and moderate without it | `schema.js`, `callWithRetry`, scenario 12 |
| Model answers for a different nomination | LLM05 | Analyst reply | `nomination_id` must match or the reading is discarded | `moderateNomination`, test |
| Citation invents detail or cites an unapproved nomination | **LLM09 Misinformation** | Citation Writer | Sources must exist, be approved, for this nominee and category; two failed drafts hand it to a person | `guardCitation`, `writeCitation`, scenario 15 |
| Model scores some groups lower | LLM09 | Specificity, alignment | Scores are advisory and shown beside the text; two people decide; evaluation by team, site and shift before a version is pinned | [foundry/README.md](../foundry/README.md), [responsible-ai.md](responsible-ai.md) |
| Agent instructions reveal something useful | **LLM07 System prompt leakage** | Instructions | Instructions hold no secrets, ids or data; they are published here | `appPackage/instructions.md`, `foundry/*.md` |
| Poisoned grounding data | **LLM04 Data and model poisoning**, **LLM08 Vector and embedding weaknesses** | Grounding | Not applicable by design: no knowledge sources, no vector index, no fine-tuning; nomination text is never used as knowledge or training data | Design ([decisions.md](decisions.md)) |
| Compromised dependency or action | **LLM03 Supply chain** | Build | Zero runtime dependencies; Dependabot for GitHub Actions; gitleaks in CI; Python SDK only for `provision.py` | `package.json`, `.github/` |
| Very large file or text exhausts cost or time | Denial of service; **LLM10 Unbounded consumption** | Intake, agents | 5,000 rows per file, 2,000 characters per nomination, 254 per field, bounded arrays in schemas, at most two attempts per agent call | `policy.js`, `intake.js`, `schema.js` |
| Spreadsheet formula in a CSV runs on a moderator's machine | Tampering, elevation | CSV import and export | Cells starting with `= + - @`, full-width variants, tab or carriage return neutralised on import and again on export | `csv.js`, scenario 08 |
| Mis-encoded export garbles names into records | Tampering | CSV import | UTF-16 and invalid UTF-8 refused with a fix the person can act on | `decodeCsvInput`, scenario 16 |
| Someone submits as another person | Spoofing | Nominations API | Nominator taken from the signed-in user's token, never from the request body | `openapi.yaml` design, `submitNomination` |
| Self-nomination, repeat nominations, ballot stuffing | Tampering | Intake, eligibility | Self-nomination refused (by sign-in name and by id); duplicates by round, nominator and nominee, case-insensitive; one per nominator per category per round | `intake.js`, `eligibility.js`, scenarios 06, 07 |
| A conflicted moderator decides | Elevation of privilege | Decisions | Conflict check on every decision and winner: not on panel, nominator, nominee, same team, anywhere in the reporting line | `conflict.js`, scenario 09 |
| One person decides alone | Elevation of privilege | Decisions, winner | Two agreeing moderators per nomination; one decision per moderator; two distinct unconflicted panel moderators per winner; publish gate checks again | `decisions.js`, `publish.js`, scenario 14 |
| A decision is denied or altered later | Repudiation | Decisions | Each decision records moderator, decision, reason, acknowledged flags and time; records are never mutated; final records cannot change | `recordDecision`, [dataverse/README.md](../dataverse/README.md) |
| Moderator queue leaks to non-panel users | Information disclosure, elevation | Round summary, queue | `getRoundSummary` returns 403 for anyone not on the panel; moderators see their own queue only | `openapi.yaml` design (the API is not included) |

Pattern matching does not stop a determined injection, and the content floors will miss some sensitive phrasing.
The lists are a floor, not a classifier. The design does not rely on them alone: the model and the platform can add
flags, every nomination is read by two people, and even an injection that is not detected cannot approve, decide,
remove a flag or send anything.

## Microsoft platform controls to switch on

These sit outside the code and should be configured in the environment. Names and availability change; verify in
your tenant.

| Control | Product | Why |
|---|---|---|
| Content filters and Prompt Shields | Foundry guardrails (attach a named policy with `FOUNDRY_RAI_POLICY`) | A model-level layer against jailbreaks and document attacks, in addition to the code floors |
| Text analysis and Prompt Shields before the model | Azure AI Content Safety (optional) | Extra add-only signals through `platformFlags`; severity threshold is a policy choice |
| Agent identity and ownership | Microsoft Entra Agent ID (preview at the time of writing) | An accountable owner and sponsor for each agent; access reviews and Conditional Access for agents where available |
| Agent inventory and oversight | Microsoft Agent 365 | One place to see the Recognition Assistant, the Coordinator and the Foundry agents, and who owns them |
| Environment governance | Power Platform Managed Environments and data policies | Allow only Dataverse, Teams, Office 365 Outlook, the nominations API connector and the Foundry call; block generic HTTP and anonymous channels |
| Data loss prevention | Microsoft Purview DLP (including DLP for Microsoft 365 Copilot where available) and Power Platform data policies | Stop sensitive content moving to places the design does not intend |
| Data security posture, audit and retention | Microsoft Purview (DSPM for AI, Audit, Data Lifecycle Management) | Visibility of prompts and responses, audit of agent use, retention that matches your records policy |
| Threat protection | Microsoft Defender for Cloud (AI threat protection), Defender for Cloud Apps | Alerts on suspicious prompts, credential misuse and anomalous agent use |
| Workload identity | Microsoft Entra Conditional Access for workload identities | Restrict where the API's managed identity can be used from |

## Data protection and privacy

- **Minimisation.** The Moderation Analyst receives one nomination, masked and fenced, and the code flags. The
  Citation Writer receives only redacted text of approved nominations. Neither receives the nominator, the directory
  or any sensitive attribute. The nominee snapshot on a record holds team, site, shift and role level only.
- **No sensitive attributes.** Gender, age, ethnicity, religion, health, disability and similar attributes are never
  used, stored for this purpose or inferred. The fairness report refuses them by name.
- **Residency.** Choose a Foundry region and deployment type that meet your residency obligations. Global
  deployment types may process prompts outside the region.
- **Retention.** Nomination text and flags are personal data about two people. Keep them only as long as the
  programme needs (for example until the appeal window closes after announcement), then delete the text and keep the
  outcome. Set this in your records policy.
- **Subject access.** Nominations are keyed by id and by nominator and nominee sign-in names, so a person's records
  are easy to find, export or delete.

## Next hardening steps (not implemented)

| Step | Why |
|---|---|
| Build and test the nominations API, including per-call authorisation and rate limiting | The API is designed here, not included |
| Private networking for the API and Foundry | Remove public data-plane endpoints |
| Column security on nomination text and a create-only privilege on decisions in Dataverse | Enforce the audit approach in the platform, not only in code |
| An appeal record type and flow | Appeals are a process today (see [responsible-ai.md](responsible-ai.md)) |
| A labelled evaluation set and a red-team run against the live agents | Measure flag recall, injection resistance and score parity rather than assume them |
| Localised content floors | The patterns are English terms and mostly Australian phone formats |
| Pin GitHub Actions to commit SHAs | Stronger supply chain protection than major-version tags |

## Reporting a vulnerability

See [SECURITY.md](../SECURITY.md).
