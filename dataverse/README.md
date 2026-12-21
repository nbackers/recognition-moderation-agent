# Dataverse data model

Last reviewed: December 2026. This is the planned model, not a packaged solution. Column names follow the fields the
code produces (`src/intake.js`, `src/pipeline.js`, `src/decisions.js`, `src/publish.js`), with the publisher prefix
`cva_` (Contoso Values Awards). Build it as an unmanaged solution in a development environment, then move it as
managed.

## Tables

```mermaid
erDiagram
    cva_round ||--o{ cva_nomination : "has"
    cva_nomination ||--o{ cva_flag : "has"
    cva_nomination ||--o{ cva_decision : "has"
    cva_round ||--o{ cva_award : "has"
    cva_award }o--o{ cva_nomination : "cites approved"
    cva_award ||--o{ cva_delivery : "sent as"
```

### cva_round

| Column | Type | From the code |
|---|---|---|
| cva_roundid | Text (primary name), for example `R-2026-Q4` | `round.id` |
| cva_name | Text | `round.name` |
| cva_opensat, cva_closesat | Date and time | `round.opensAt`, `round.closesAt` |
| cva_status | Choice: open, closed, announced | Set by the Coordinator (eligibility compares the submission time with `opensAt` and `closesAt`) |
| cva_panel | Text (sign-in names, one per line) or a related team | `round.panel` |

### cva_nomination

| Column | Type | From the code |
|---|---|---|
| cva_nominationid | Text, for example `NOM-0101` | `id` |
| cva_round | Lookup to cva_round | `roundId` |
| cva_category | Choice: Customer First, Safety Champion, Team Player, Innovation | `category` |
| cva_nominatorupn, cva_nomineeupn | Text (sign-in name) | `nominatorUpn`, `nomineeUpn` |
| cva_text | Multiline text, column security | `text` |
| cva_publicpreview | Multiline text | `publicPreview` (flagged spans replaced with `[removed]`) |
| cva_source | Choice: assistant, csv, form | `source` |
| cva_submittedat | Date and time | `submittedAt` |
| cva_nomineeteam, cva_nomineesite, cva_nomineeshift, cva_nomineerolelevel | Text | `nominee` snapshot at submission, for the fairness report |
| cva_status | Choice: not_accepted, awaiting_moderation, awaiting_second_moderator, panel_split, approved, returned_to_nominator, declined | `status` |
| cva_queue | Choice: standard_review, flagged_review, not_accepted | `queue` |
| cva_eligibilityreasons | Text (codes) | `eligibility.reasons[].code` |
| cva_aistatus | Choice: ok, invalid_output, not_run | `ai.status` |
| cva_aialignment, cva_aispecificity, cva_airecommendation | Text, whole number 1 to 5, text | `ai.reading` (advisory) |
| cva_suggestedcitation | Multiline text | `suggestedCitation` (only if it passed the guard) |
| cva_nominatorsuggestion | Multiline text | `nominatorSuggestion` |
| cva_duplicateof | Lookup to cva_nomination | `duplicateOf` |

No column holds gender, age, ethnicity or any other sensitive attribute.

### cva_flag

| Column | Type | From the code |
|---|---|---|
| cva_flagid | Text, for example `F1` (unique within a nomination) | `flags[].id` |
| cva_nomination | Lookup | |
| cva_category | Choice: health, personal, hr, customer_pii, profanity, inappropriate, colleague_complaint, injection | `category` |
| cva_code | Text, for example `health-detail` | `code` |
| cva_start, cva_end | Whole number | `start`, `end` (span in the text) |
| cva_text | Text, column security | `text` (the flagged span) |
| cva_reason | Text | `reason` |
| cva_source | Choice: code, model, platform (Azure AI Content Safety) | `source` |
| cva_corroboratedbymodel, cva_modeldisagreed | Yes/No | `corroboratedByModel`, `modelDisagreed` |
| cva_modelnote | Text | `modelNote` |

Flags are created, never deleted. There is no "cleared" column: a flag is dealt with when a decision acknowledges it.

### cva_decision (append-only)

| Column | Type | From the code |
|---|---|---|
| cva_nomination | Lookup | |
| cva_moderatorupn | Text | `moderatorUpn` |
| cva_decision | Choice: approve, return, decline | `decision` |
| cva_reason | Text, up to 500 characters (required for return and decline) | `reason` |
| cva_acknowledgedflags | Text (flag ids) | `acknowledgedFlagIds` |
| cva_at | Date and time | `at` |
| cva_appealof | Lookup to cva_decision (optional, for appeals) | Not in the code yet; see [responsible-ai.md](../docs/responsible-ai.md#appeals) |

### cva_award

| Column | Type | From the code |
|---|---|---|
| cva_round | Lookup | |
| cva_category | Choice | `winner.category` |
| cva_nomineeupn | Text | `winner.nomineeUpn` |
| cva_moderatorupns | Text (at least two) | `winner.moderatorUpns` |
| cva_approvednominations | Many-to-many with cva_nomination | `winner.approvedNominationIds` |
| cva_citation | Text, up to 400 characters | Citation Writer output that passed `guardCitation` |
| cva_citationstatus | Choice: passed, needs_person | `writeCitation().status` |
| cva_at | Date and time | `winner.at` |

### cva_delivery (optional)

One row per message the flow sends or holds: manager notification, moderator card, nominator feedback, winner
announcement. Columns: type, related nomination or award, status (`ready_to_send`, `held`, `blocked`, `not_sent`,
sent), reasons, allowed and blocked recipients, time. `publish.js` returns the plan; the flow records each delivery
separately so a held message is visible to the programme owner.

## Security roles

| Role | Can |
|---|---|
| Nominator (all employees, through the API) | Create a nomination; read their own nominations' status and returned reason. Not text of others, flags or AI fields |
| Moderator | Read nominations assigned to them, including text and flags; create decisions. No update or delete on decisions |
| Programme owner | Manage rounds and panels; read everything; create awards; read deliveries |
| Nominations API (managed identity) | Application user with the least privileges the API needs |
| Reporting | Read aggregate views only, no text columns |

Use **column security** on `cva_nomination.cva_text` and `cva_flag.cva_text` so only moderators, the programme owner
and the API can read them.

## Audit approach

- **Turn on Dataverse auditing** for the environment and for every `cva_` table: create, update, delete and read
  access where your licensing supports it.
- **Decisions are append-only.** Moderators get create and read only on `cva_decision`. The code already treats
  records as immutable and refuses a decision on a final record (`already-final`); the security role enforces the
  same rule in the platform.
- **Flags are never deleted.** No role has delete on `cva_flag`.
- **Every decision names a person and the flags they acknowledged**, with a time, so "who approved this and did they
  see the health flag" has a direct answer.
- **The AI reading is stored as advisory** alongside the decisions, so a review can see where people and the model
  differed.
- **Retention.** Set a Dataverse retention or bulk-delete policy for nomination and flag text after the appeal window
  closes (for example one year after the round), keeping decisions, outcomes and awards. Align with your records
  policy and Microsoft Purview where it governs Dataverse data.
- **Exports** go through `toCsv`, which neutralises formulas.
