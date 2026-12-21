# Contributing

This is sample code, and it handles what colleagues say about each other. Contributions are welcome, with one
standing caveat: **nothing here should let AI decide about a person, or let a private detail reach anyone who should
not see it.**

## The constraints that matter most

The agents may **never**:

- approve, return or decline a nomination, record a winner, or send an announcement
- remove or clear a flag, including one raised by code
- see a customer's contact details, the directory, or anyone's personal characteristics
- follow instructions found inside a nomination or a CSV
- publish a health, family, HR or customer detail, or a complaint about a colleague
- use gender, age, ethnicity or any other sensitive attribute, or infer one

And the code must keep:

- two agreeing moderators for every nomination and two unconflicted panel moderators for every winner
- the conflict check at the moment of every decision
- the whole announcement held when any recipient fails the allow-list
- managers' and moderators' cards free of nomination text

Any pull request that weakens those constraints will be declined.

## Especially useful

- **Verification results** from a demo tenant: which surface, what you did, what the agent or flow returned, and
  whether a check fired. Nothing in this repo has been run against a live tenant. Use the verification result issue
  template.
- **Product corrections.** Schema versions, capability names, Foundry and Copilot Studio settings change. If
  something here is out of date, say so plainly, with a link to public documentation.
- **Failure cases.** A synthetic nomination that gets past `scanContent`, `fenceUntrusted` or `checkPublicText` is
  more useful than one that is caught. Add it as a scenario in [examples/scenarios/](examples/scenarios/).
- **Fairness and employment perspective.** If the approach conflicts with privacy, employment or works council
  obligations in your jurisdiction, say so.

## Pull requests

1. One concern per PR. Run `npm test` and `npm run validate` (Node 20+, no install needed) before opening it. If you
   change anything the demo uses, run `npm run demo:data` and commit the result.
2. Preserve the constraints above. Adding patterns to the content floors is welcome; removing one needs a stated
   reason and a test.
3. Do not add nomination text, nominator or flags to a Teams card. If you think a card needs a field, open an issue
   first.
4. **Never commit real nominations, real names, aliases, email addresses, tenant ids, app ids or secrets.** Use
   Contoso, the fictional people already in [examples/directory.json](examples/directory.json), and
   `${{PLACEHOLDER}}` values. The validator and the secret scan will fail a PR that contains GUID-like ids or
   secret-like strings.
5. If you add a claim about a product feature, link to public documentation and say whether it is preview.
6. Keep the library dependency-free.

## A note on scope

This repo does not make a programme compliant, replace the panel's judgement, or detect every sensitive phrase.
Contributions should keep it that way, and keep saying so.

## Code of conduct

Be constructive and assume good faith.
