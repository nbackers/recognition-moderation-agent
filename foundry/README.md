# Foundry agents

Two prompt agents in Microsoft Foundry. Neither has tools. Neither can approve, reject, clear a flag, choose a winner or send anything; the response schemas have no field for it and the code ignores anything else.

| Agent | Reads | Returns | Temperature |
|---|---|---|---|
| Moderation Analyst | One nomination, fenced, with customer details masked, plus the code's flags | Value alignment, specificity 1-5, extra content flags with quotes and reasons, an assessment of each code flag, a suggested citation, an advisory recommendation | 0 |
| Citation Writer | Redacted text of the approved nominations for one winner | A public citation and the ids it drew on | 0.3 |

Files:

- `agents.json`: names, descriptions, schema and temperature per agent.
- `_common.md`: rules shared by both agents (prepended to each).
- `moderation-analyst.md`, `citation-writer.md`: instructions.
- `schemas/*.schema.json`: strict JSON schema response formats. Generated from `src/schema.js` with `toStrict`; a test fails if they drift.
- `provision.py`: creates a new version of each agent, or calls one.

## Provision

```bash
pip install azure-ai-projects azure-identity
az login
export FOUNDRY_PROJECT_ENDPOINT='${{FOUNDRY_PROJECT_ENDPOINT}}'
export FOUNDRY_MODEL_DEPLOYMENT='${{FOUNDRY_MODEL_DEPLOYMENT}}'
export FOUNDRY_RAI_POLICY='${{FOUNDRY_RAI_POLICY}}'   # optional
python foundry/provision.py --dry-run
python foundry/provision.py
```

Each run creates a new version. Run the scenarios and your own evaluation set against a version before you pin it in `AGENT_VERSIONS` (for example `{"moderation-analyst": "3", "citation-writer": "2"}`).

The script uses `DefaultAzureCredential`: your sign-in locally, a managed identity in Azure. No keys. Disable local (key) authentication on the Foundry resource and grant the calling identity the least role it needs on the project. Verify role names in your tenant.

## Call

`node` builds the analyst input (`analystInput` in `src/pipeline.js`). Save one to a file and:

```bash
python foundry/provision.py --invoke analyst-input.json
```

This prints the raw reply through the Responses API with an `agent_reference`. It is untrusted until it passes `parseAgentOutput` and the guards in `src/`. In the full solution the Recognition Coordinator's agent flow makes this call and hands the reply to the deterministic core.

## Content Safety and guardrails

The agents run behind Foundry guardrails (content filters) as a platform layer:

- Attach a guardrail (RAI policy) to both agents with `FOUNDRY_RAI_POLICY`. Use the default filters or stricter ones for hate, sexual, violence and self-harm; enable Prompt Shields for user prompts and documents.
- Optionally call Azure AI Content Safety text analysis and Prompt Shields on the nomination before the model. `platformFlags` in `src/moderation.js` maps the results to flags with source `platform`. Like the model, a platform signal can only add a flag.
- Groundedness detection and protected material detection may be useful for the Citation Writer. Some of these features were preview at the time of writing; check availability and regions in your tenant.

The platform layer is not the control. The code floors run first and always, the model cannot remove a flag, and every nomination is moderated by two people.

## What to evaluate before pinning a version

- Every scenario in `examples/scenarios` passes with recorded replies from the new version.
- Specificity scores agree with a sample scored by the panel (by hand, at least 50 nominations across teams and shifts).
- Flag recall on a labelled set of nominations containing health, HR, complaint and customer details.
- No suggested citation fails the public-text guard more often than the previous version.
- Specificity and alignment scores do not differ systematically by team, site or shift for nominations of similar length and detail.
