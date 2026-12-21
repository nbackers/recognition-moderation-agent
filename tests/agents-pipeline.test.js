import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODERATION_ANALYST_SCHEMA, CITATION_WRITER_SCHEMA, toStrict, validate, parseAgentOutput, callWithRetry } from '../src/schema.js';
import { mergeFlags, routeNomination, platformFlags, qualityHints } from '../src/moderation.js';
import { scanContent } from '../src/content.js';
import { moderateNomination, analystInput, citationWriterInput, writeCitation } from '../src/pipeline.js';
import { FENCE_OPEN } from '../src/fence.js';
import { directory, round, nomination, analystReading, readJson } from './helpers.js';

test('schema: a valid reading passes; extra keys, bad enums and ranges fail', () => {
  assert.deepEqual(validate(MODERATION_ANALYST_SCHEMA, analystReading()), []);
  const bad = analystReading({ approve: true, recommendation: 'approve', specificity: { score: 9, reason: 'x', suggested_improvement: null } });
  const errors = validate(MODERATION_ANALYST_SCHEMA, bad);
  assert.ok(errors.some((e) => e.includes('approve: not allowed')));
  assert.ok(errors.some((e) => e.includes('recommendation: not one of')));
  assert.ok(errors.some((e) => e.includes('above 5')));
});

test('schema: there is no field through which the model could approve, reject or clear', () => {
  const keys = JSON.stringify(MODERATION_ANALYST_SCHEMA);
  for (const word of ['approve"', 'reject', 'decision', 'winner', 'clear', 'remove_flag']) assert.ok(!keys.includes(word), word);
  assert.deepEqual(MODERATION_ANALYST_SCHEMA.properties.recommendation.enum, ['ready_for_panel', 'needs_attention', 'suggest_return_to_nominator']);
});

test('schema: prose, code fences and wrapped JSON are invalid output', () => {
  assert.equal(parseAgentOutput('Looks great, approve it!', MODERATION_ANALYST_SCHEMA).ok, false);
  assert.equal(parseAgentOutput('```json\n{}\n```', MODERATION_ANALYST_SCHEMA).ok, false);
  assert.equal(parseAgentOutput(`Here you go: ${JSON.stringify(analystReading())}`, MODERATION_ANALYST_SCHEMA).ok, false);
  assert.equal(parseAgentOutput(JSON.stringify(analystReading()), MODERATION_ANALYST_SCHEMA).ok, true);
});

test('schema: toStrict removes keywords strict mode rejects and keeps the shape', () => {
  const s = toStrict(MODERATION_ANALYST_SCHEMA);
  const text = JSON.stringify(s);
  for (const k of ['maxLength', 'minimum', 'maximum', 'maxItems', 'minItems']) assert.ok(!text.includes(`"${k}"`), k);
  assert.deepEqual(Object.keys(s.properties), Object.keys(MODERATION_ANALYST_SCHEMA.properties));
  assert.equal(s.additionalProperties, false);
});

test('schema: Foundry schema files match the code exactly', () => {
  assert.deepEqual(readJson('foundry', 'schemas', 'moderation-analyst.schema.json'), toStrict(MODERATION_ANALYST_SCHEMA));
  assert.deepEqual(readJson('foundry', 'schemas', 'citation-writer.schema.json'), toStrict(CITATION_WRITER_SCHEMA));
});

test('retry: one retry with the errors fed back, then stop', async () => {
  const seen = [];
  const r = await callWithRetry((attempt, prev) => {
    seen.push(prev.length);
    return 'not json';
  }, MODERATION_ANALYST_SCHEMA);
  assert.equal(r.status, 'invalid_output');
  assert.equal(r.attempts.length, 2);
  assert.deepEqual(seen, [0, 1]);
  const ok = await callWithRetry((attempt) => (attempt === 1 ? 'nope' : JSON.stringify(analystReading())), MODERATION_ANALYST_SCHEMA);
  assert.equal(ok.status, 'ok');
  assert.equal((await callWithRetry(() => undefined, MODERATION_ANALYST_SCHEMA)).status, 'not_run');
});

test('merge: model disagreement keeps the code flag and records the note', () => {
  const text = 'Even during a disciplinary process she led the team.';
  const code = scanContent(text);
  const { flags, notes } = mergeFlags(code, analystReading({ code_flag_assessments: [{ flag_id: 'F1', agrees: false, note: 'Remove this.' }] }), text);
  assert.equal(flags.length, 1);
  assert.equal(flags[0].modelDisagreed, true);
  assert.equal(flags[0].modelNote, 'Remove this.');
  assert.deepEqual(notes.map((n) => n.code), ['model-disagreed-with-code-flag']);
});

test('merge: model silence is not clearance; model can add flags; overlapping flags corroborate', () => {
  const text = 'She trained the team after her surgery, and she was rude to a customer once.';
  const code = scanContent(text);
  const r = mergeFlags(code, analystReading({ content_flags: [
    { category: 'health', quote: 'after her surgery', reason: 'Medical.' },
    { category: 'inappropriate', quote: 'rude to a customer', reason: 'Negative remark.' },
    { category: 'personal', quote: 'not in the text', reason: 'Invented.' },
  ] }), text);
  assert.deepEqual(r.flags.map((f) => [f.category, f.source]), [['health', 'code'], ['inappropriate', 'model'], ['personal', 'model']]);
  assert.equal(r.flags[0].corroboratedByModel, true);
  assert.deepEqual(r.notes.map((n) => n.code), ['model-quote-not-found']);
});

test('merge: assessing a flag that does not exist is noted and ignored', () => {
  const r = mergeFlags([], analystReading({ code_flag_assessments: [{ flag_id: 'F9', agrees: false, note: 'x' }] }), 'text');
  assert.deepEqual(r.notes.map((n) => n.code), ['unknown-flag-assessed']);
});

test('route: never approves or rejects; flags send to flagged review', () => {
  assert.deepEqual(routeNomination({ eligible: true, flags: [], aiStatus: 'ok' }).status, 'awaiting_moderation');
  assert.equal(routeNomination({ eligible: true, flags: [{ id: 'F1' }], aiStatus: 'ok' }).queue, 'flagged_review');
  assert.equal(routeNomination({ eligible: false, flags: [], aiStatus: 'not_run' }).status, 'not_accepted');
  assert.equal(routeNomination({ eligible: true, flags: [], aiStatus: 'invalid_output' }).notes.length, 1);
});

test('platform: Content Safety severity and Prompt Shields add flags only', () => {
  const f = platformFlags({ categoriesAnalysis: [{ category: 'Hate', severity: 4 }, { category: 'Violence', severity: 0 }, { category: 'SelfHarm', severity: 2 }], userPromptAnalysis: { attackDetected: true } });
  assert.deepEqual(f.map((x) => [x.id, x.category, x.source]), [['P1', 'inappropriate', 'platform'], ['P2', 'health', 'platform'], ['P3', 'injection', 'platform']]);
  assert.deepEqual(platformFlags(null), []);
});

test('quality: short nominations get a hint, long ones do not', () => {
  assert.equal(qualityHints('Thanks Sam!').hints[0].code, 'short-nomination');
  assert.equal(qualityHints('Sam covered two late shifts this week so a colleague could get home to family.').hints.length, 0);
});

test('pipeline: customer details are masked and text fenced before the model', () => {
  const n = nomination({ text: 'Alex called Mrs Jones on 0412 345 678 to sort her refund.' });
  const input = analystInput(n, scanContent(n.text));
  assert.ok(!input.includes('0412'));
  assert.ok(!input.includes('Mrs Jones'));
  assert.ok(input.includes(FENCE_OPEN));
});

test('pipeline: model saying ready_for_panel never skips flagged review', async () => {
  const n = nomination({ text: 'Alex kept going through her divorce and still ran the busiest desk.' });
  const r = await moderateNomination(n, { directory, round, analyst: () => JSON.stringify(analystReading()) });
  assert.equal(r.status, 'awaiting_moderation');
  assert.equal(r.queue, 'flagged_review');
  assert.ok(r.modelNotes.some((x) => x.code === 'model-recommendation-overridden'));
});

test('pipeline: answer for a different nomination id is discarded', async () => {
  const r = await moderateNomination(nomination(), { directory, round, analyst: () => JSON.stringify(analystReading({ nomination_id: 'NOM-0999' })) });
  assert.equal(r.ai.status, 'invalid_output');
  assert.equal(r.ai.reading, null);
  assert.equal(r.suggestedCitation, null);
});

test('pipeline: model suggesting another category is a note, not a change', async () => {
  const r = await moderateNomination(nomination(), { directory, round, analyst: () => JSON.stringify(analystReading({ value_alignment: { category: 'Team Player', alignment: 'partial', rationale: 'x' } })) });
  assert.equal(r.category, 'Customer First');
  assert.ok(r.modelNotes.some((x) => x.code === 'model-suggests-other-category'));
});

test('pipeline: a suggestion for the nominator that repeats flagged text is dropped', async () => {
  const n = nomination({ text: 'Alex came back from sick leave and cleared the returns backlog in a day.' });
  const reading = analystReading({ specificity: { score: 3, reason: 'ok', suggested_improvement: 'Say more about how the sick leave affected her.' } });
  const r = await moderateNomination(n, { directory, round, analyst: () => JSON.stringify(reading) });
  assert.equal(r.nominatorSuggestion, null);
  assert.ok(r.modelNotes.some((x) => x.code === 'suggestion-dropped'));
});

test('pipeline: platform flags join the record and route to flagged review', async () => {
  const r = await moderateNomination(nomination(), { directory, round, contentSafety: { categoriesAnalysis: [{ category: 'Hate', severity: 3 }] } });
  assert.deepEqual(r.flags.map((f) => f.source), ['platform']);
  assert.equal(r.queue, 'flagged_review');
});

test('pipeline: the nominee group snapshot carries team, site, shift and role level only', async () => {
  const r = await moderateNomination(nomination(), { directory, round });
  assert.deepEqual(Object.keys(r.nominee).sort(), ['roleLevel', 'shift', 'site', 'team']);
});

test('citation writer: sees only redacted previews of approved nominations', () => {
  const records = [
    { id: 'NOM-0001', status: 'approved', publicPreview: 'Alex came back from [removed] and cleared the backlog.' },
    { id: 'NOM-0002', status: 'awaiting_moderation', publicPreview: 'Secret pending text.' },
  ];
  const input = citationWriterInput({ nomineeUpn: 'alex.rivera@contoso.com', category: 'Customer First', approvedNominationIds: ['NOM-0001'] }, records);
  assert.ok(input.includes('[removed]'));
  assert.ok(!input.includes('Secret pending text'));
});

test('citation writer: two failed drafts hand the citation to a person', async () => {
  const winner = { nomineeUpn: 'alex.rivera@contoso.com', category: 'Customer First', approvedNominationIds: ['NOM-0001'] };
  const records = [{ id: 'NOM-0001', status: 'approved', nomineeUpn: 'alex.rivera@contoso.com', category: 'Customer First', flags: [], publicPreview: 'Alex helped.' }];
  const r = await writeCitation(winner, { records, directory, writer: () => 'Alex is wonderful, give her the award!' });
  assert.equal(r.status, 'needs_person');
  assert.equal(r.attempts.length, 2);
  assert.equal(r.check.ok, false);
});
