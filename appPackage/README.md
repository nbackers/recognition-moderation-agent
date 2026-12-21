# appPackage

The Microsoft 365 Copilot declarative agent package for the **Recognition Assistant**.

| File | Purpose |
|---|---|
| `manifest.json` | Microsoft 365 app manifest (schema 1.19). Declares the declarative agent. |
| `declarativeAgent.json` | Declarative agent manifest (schema v1.5): instructions, the People capability, conversation starters, the nominations API action. |
| `instructions.md` | The agent's instructions, loaded with `$[file('instructions.md')]`. Under 8,000 characters. |
| `ai-plugin.json` | API plugin manifest (schema v2.2) for the nominations API. |
| `openapi.yaml` | OpenAPI 3.0 description of the nominations API: four operations only. |

## What the assistant can and cannot do

| It can | It cannot |
|---|---|
| Find a colleague with People and confirm them with `findNominee` | Nominate on someone else's behalf (the API uses the signed-in user) |
| Help make a nomination specific and suggest a value | Moderate, approve, return, decline or choose a winner |
| Keep health, HR, family and customer details out of the draft | Read other people's nominations, flags or moderator notes |
| Submit after an Adaptive Card confirmation (`submitNomination`) | Bypass intake or eligibility: the API runs the same code as the CSV import |
| Give a moderator an aggregate round summary (`getRoundSummary`) | Show a summary to anyone not on the panel (the API returns 403) |

The instructions ask the assistant to keep private details out. That is helpful, not a control. The controls are in the API and the deterministic core: content floors, eligibility, two moderators and the public-text guard.

## Add icons before packaging

This repo contains no binary files. Before you package the app, add two icons here:

- `color.png`: 192 x 192, full colour
- `outline.png`: 32 x 32, white on transparent

Check the current icon requirements in the Microsoft 365 app manifest documentation.

## Placeholders

Every identifier is a `${{NAME}}` placeholder resolved by the Microsoft 365 Agents Toolkit from `env/.env.<environment>`. Never replace them with real values in source control.

| Placeholder | Where | What |
|---|---|---|
| `TEAMS_APP_ID` | `manifest.json` | Written by the toolkit at provision time |
| `OAUTH_REFERENCE_ID` | `ai-plugin.json` | The OAuth / Entra SSO registration for the nominations API |
| `OPENAPI_SERVER_URL` | `openapi.yaml` | Base URL of the nominations API you host |
| `AWARDS_API_SCOPE` | `openapi.yaml` | Delegated scope exposed by the API's Entra app registration |
| `AAD_APP_TENANT_ID` | `openapi.yaml` | Your tenant, set in your local env file only |

## The nominations API

Not included. It is a thin layer you host (for example Azure Functions with a managed identity, writing to Dataverse) that calls the same modules as the tests: `intakeForm` in `src/intake.js`, `checkEligibility` in `src/eligibility.js`, and `moderateNomination` in `src/pipeline.js`. See [docs/architecture.md](../docs/architecture.md).

## Verify before packaging

Capability names, schema versions and fields change. **Verify against the current declarative agent schema and your Agents Toolkit version before packaging.** `npm run validate` checks shape and consistency only (manifest, agent, plugin and OpenAPI reference each other; placeholders; instruction length).

Declarative agents in Microsoft 365 Copilot require a Microsoft 365 Copilot licence or, for some scenarios, pay-as-you-go metering. Check current licensing for your organisation.
