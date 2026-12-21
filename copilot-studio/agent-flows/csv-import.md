# Agent flow: CSV import

An agent flow (Power Automate flow callable from the Coordinator) that imports a CSV export of nominations, for example from Microsoft Forms through Excel, or another HR system. Design only; verify action names in your tenant.

## Trigger

- The Coordinator calls it with a file the programme owner attached, or
- a file is added to the round's import folder in the programme's SharePoint library.

## Input file

UTF-8 CSV (with or without BOM). UTF-16 exports are refused with `unsupported-encoding` and a fix ("save it as CSV UTF-8"); invalid UTF-8 is refused with `invalid-utf8`. Nothing is guessed, so names are never silently mangled (scenario 16).

| Column | Required | Rule |
|---|---|---|
| `submitted_at` | yes | ISO date or date-time |
| `round_id` | yes | Must match the open round |
| `category` | yes | One of the four values |
| `nominator_upn` | yes | A Contoso sign-in name |
| `nominee_upn` | yes | A Contoso sign-in name |
| `nomination_text` | yes | 20 to 2,000 characters after cleaning |
| `source` | no | For example `forms`, `kiosk` |

## Steps

1. **Read the file** content as bytes (base64) and send it to the import endpoint. The flow does not parse CSV itself: Power Automate expressions are not a safe CSV parser.
2. **`importCsv`** (deterministic core):
   - decodes and checks the encoding
   - checks the header (`missing-columns`, `duplicate-columns`) and row count (`too-many-rows`)
   - cleans each field: control and zero-width characters removed, lengths enforced (`field-too-long`, `text-too-long`)
   - neutralises any cell that starts with `=`, `+`, `-`, `@` (after leading spaces, including full-width forms), tab or carriage return by prefixing a single quote (`formula-neutralised` warning)
   - removes duplicates of the same nominee and nominator in the same round (`duplicate`, with the id it duplicates)
3. **`applyEligibility`**: self-nomination, nominator and nominee active, nominee not on the panel, one nomination per nominator per category per round. Ineligible rows become `not_accepted` with a reason. They are kept for the audit trail and the fairness counts, and nobody is notified.
4. **`moderateNomination`** for each accepted row: code content floors, then the Moderation Analyst with customer details masked, then the merge (the model can add flags, never remove them).
5. **Write** each record to Dataverse.
6. **Route** with the Route to moderators topic.
7. **Return a summary** to the Coordinator: accepted, duplicates, rejected by reason, not accepted by reason, neutralised cells, flagged for review. Counts and row numbers only, no nomination text.

## Export

When the programme owner exports the round to CSV (for records or Power BI), `toCsv` neutralises formulas again. A cell that was safe in Dataverse could still be dangerous when opened in a spreadsheet.

## Failure handling

- A file-level error (encoding, header, row count) imports nothing and reports the reason.
- A row-level error skips that row only and reports its row number and reason.
- If the Moderation Analyst is unavailable or returns invalid output twice, the record is still created and routed with code flags only and a note: "AI reading unavailable, moderate without it". The model is never a dependency for safety.
