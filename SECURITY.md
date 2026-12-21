# Security

## Reporting a vulnerability

Please report security issues privately, using GitHub's **private vulnerability reporting** on this repository
(Security tab, "Report a vulnerability"). Do not open a public issue for a security problem.

Include what you found, how to reproduce it with synthetic input, and what impact you think it has. This is a
personal sample repository with no support commitment, but reports will be read and acknowledged as soon as
practical.

## In scope

- A check in [src/](src/) that lets through something it should stop:
  - a health, HR, personal or customer detail that reaches a public preview, citation or card
  - a model reply that clears or removes a flag
  - an instruction in a nomination that changes a decision, a winner or a send
  - a conflicted or lone moderator recording a decision or a winner
  - a recipient outside the allow-list receiving any part of an announcement
  - a spreadsheet formula surviving CSV import or export
  - a fairness output that identifies a person or uses a sensitive attribute
- A manifest, agent instruction, card template or design document that would, if followed, widen access to
  nomination text, give an agent excessive agency, or use maker credentials where the signed-in user's should apply.
- A secret, real identifier or real content committed to the repo.

## Out of scope

- Vulnerabilities in Microsoft 365 Copilot, Copilot Studio, Microsoft Foundry, Azure AI Content Safety, Power
  Automate, Teams, Dataverse, Microsoft Entra, Agent 365 or Purview themselves. Report those to the Microsoft
  Security Response Center through its public reporting process.
- Issues in your own tenant's configuration.

## What this repo contains

- **No secrets.** Every id, URL and credential reference is a placeholder of the form `${{NAME}}`, or a
  `contoso.com` / `.example` value. [env/.env.dev.sample](env/.env.dev.sample) holds placeholders only; real `.env`
  files are ignored by git.
- **No real data.** All people, nominations and the Contoso Values Awards are fictional.
- **Checks.** `npm run validate` rejects GUID-like ids in the app package and environment files, secret-like
  strings, and email addresses outside fictional domains. CI also runs gitleaks.

If you deploy anything based on this repo, keep real values in your deployment tooling's secret store, not in files.

See [docs/security.md](docs/security.md) for the threat model and platform controls.
