# Design decisions

Last reviewed: December 2026. Each decision says what was chosen, what was rejected, why, and what would change it.

## 1. People decide; the AI reads

**Chosen:** two moderators decide every nomination, and two unconflicted panel moderators record every winner. The
Moderation Analyst gives a first reading; its recommendation is shown, never applied.

**Rejected:** auto-approving clean nominations, auto-rejecting vague ones, or letting a model shortlist winners.

**Why:** recognition is about people, and a wrong outcome is personal and public. A model is useful for consistency
and speed (spotting a health detail, scoring specificity) but its judgement of a colleague's work should not stand
on its own. Two people also make the result defensible when someone asks why.

**Would change if:** volumes made two-person review impractical. Even then, the first change would be one moderator
for unflagged nominations with a sample double-checked, not removing people.

## 2. Flags are add-only

**Chosen:** code floors raise flags first. The model and Azure AI Content Safety may add flags. Nothing removes one.
A code flag the model disagrees with is kept, marked "model disagreed" and shown with the model's note. A flag the
model does not mention is also kept.

**Rejected:** letting the model confirm or clear code flags to reduce false positives.

**Why:** a false positive costs a moderator a few seconds. A false negative publishes a colleague's surgery. The
asymmetry decides it. Showing the model's disagreement keeps its value without giving it the power.

## 3. Content floors in code, as a floor

**Chosen:** deterministic patterns for health, personal, HR, customer data, profanity, inappropriate remarks,
complaints about named colleagues or roles, instructions to the AI and spreadsheet formulas.

**Rejected:** relying on the model or the platform filters alone.

**Why:** a floor that runs the same way every time, without a model, is testable and cannot be talked out of
flagging. It will miss things and raise some false positives, which is why the model, the platform and two people
also read every nomination.

**Would change if:** a tested classifier with known recall on your own labelled nominations outperformed the
patterns. It would join as another add-only source, not replace them.

## 4. Mask customer details before the model, redact everything flagged before publishing

**Chosen:** customer contact details are replaced with `[customer detail removed]` in the model's input. Every
flagged span is replaced with `[removed]` in the public preview. The Citation Writer only ever sees the preview.

**Why:** the model does not need a customer's phone number to judge a Customer First nomination. The Citation Writer
cannot leak what it never saw, and the public-text guard checks anyway.

## 5. Two Foundry agents with no tools, strict schemas and one retry

**Chosen:** a Moderation Analyst and a Citation Writer, as versioned prompt agents in Foundry Agent Service with a
strict JSON schema response format, the same schema enforced in code with length and range limits, one retry with
the errors, then stop.

**Rejected:** one agent doing both; agents with tools to read the directory or write to Dataverse.

**Why:** the two jobs need different inputs (one nomination versus several approved ones) and different temperatures
(0 for reading, 0.3 for writing). Neither needs a tool: the code gives each exactly what it needs. If the model fails,
the nomination still goes to people with the code flags, so the model is never a dependency for safety.

**Would change if:** the analyst needed live context, such as a programme policy library. That would be a read-only
tool, allow-listed, with the same guards on the output.

## 6. Three surfaces, each for one job

**Chosen:** a Microsoft 365 Copilot declarative agent for nominators, a Copilot Studio agent for the programme owner
and moderators, and Foundry agents behind the core for the analysis and drafting.

**Rejected:** one Copilot Studio agent for everyone; a custom web form.

**Why:** nominating should be in Teams and Microsoft 365 Copilot, with People to find the right colleague, and
nothing else. Running a round needs topics, schedules, an agent flow and connectors, which is Copilot Studio's
strength. The analysis needs strict schemas, versioning and evaluation, which is Foundry's. Keeping them apart keeps
each agent's permissions and instructions small.

## 7. No Work IQ and no knowledge sources

**Chosen:** the Recognition Assistant uses the People capability only. The Coordinator has no knowledge sources.

**Rejected:** grounding the assistant in the nominator's mail, chats and meetings to "find examples" of what a
colleague did.

**Why:** a nomination should be what the nominator chooses to say. Pulling in work content would surface details
about colleagues and customers that the nominator never meant to share, and would make every nomination longer, not
better. Nomination text is never used as knowledge either.

**Would change if:** a programme wanted to remind people of recognition-worthy moments (for example a thank-you in a
team chat). That would be a separate, opt-in feature using Work IQ as the user, and the floors and two moderators
would still apply.

## 8. A deterministic orchestration, not model routing

**Chosen:** the pipeline is a fixed sequence in code (`moderateNomination`): intake, eligibility, floors, analyst,
merge, route. The Coordinator calls the core at every decision point and acts on its result.

**Rejected:** letting a Copilot Studio agent or a supervisor model decide which step comes next.

**Why:** the process has a known shape. A fixed path is testable without a model, auditable, and cannot skip a check.

## 9. Conflicts of interest in code, checked on every decision

**Chosen:** `checkConflict` runs when moderators are assigned and again when each one records a decision or a
winner: not on the panel, nominator, nominee, same team, anywhere in the reporting line.

**Why:** assignment can be changed by hand. Checking at the moment of decision means no route round the rule exists,
whether the decision comes from a Teams card, the queue or the API.

## 10. Fairness by programme reach, never by personal characteristics

**Chosen:** compare nominations, approvals and winners by team, site, shift and role level against headcount;
suppress groups under five; flag never-nominated, under-represented (below half the expected share) and no-winner
groups for the panel to look at.

**Rejected:** fairness analysis by gender, age, ethnicity or other sensitive attributes; adjusting outcomes to hit
quotas.

**Why:** the operational question is reach: is the night shift or the distribution centre being seen? That can be
answered without any sensitive data. Using sensitive attributes would need a lawful basis, consent and safeguards
this design does not have, so the code refuses them by name. A flag prompts action (promote the awards to that
group); it never changes a decision or adds a winner.

**Would change if:** your organisation has a lawful, governed equity analysis. It belongs in a separate, aggregate
people-analytics process with its own approvals, not in this system.

## 11. Hold the whole message when one recipient fails

**Chosen:** if any recipient fails the allow-list, the announcement is held and nothing is sent.

**Rejected:** sending to the allowed recipients and dropping the rest.

**Why:** a partial winner announcement is confusing and hard to undo. A late one is not. A person fixes the list.

## 12. Refuse a bad CSV rather than guess

**Chosen:** UTF-8 only (with or without a byte order mark); UTF-16 and invalid UTF-8 refused with a fix. Formulas
neutralised with a leading apostrophe on import and export. One bad row never blocks the batch; a file-level problem
imports nothing.

**Why:** a guessed encoding silently mangles names, and a mangled name is a wrong nominee. Formula neutralisation on
export matters because a cell that is safe in Dataverse can still run when opened in a spreadsheet.

## 13. Tell the manager, not the content

**Chosen:** the nominee's manager gets a Teams card when a nomination is accepted: team member, category, round.
No text, no nominator, no flags. No card for ineligible nominations.

**Why:** managers like to know, and it encourages recognition. The text has not been moderated yet and may contain
exactly the details the process removes.
