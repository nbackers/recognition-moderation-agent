import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAddress, checkRecipients } from '../src/outbound.js';
import { prepareAnnouncement, prepareManagerNotification, prepareNominatorFeedback } from '../src/publish.js';
import { managerNotificationCard, moderatorCard } from '../src/cards.js';
import { fairnessReport, expandGroups, roundSummary, FairnessInputError } from '../src/fairness.js';
import { DEFAULT_POLICY } from '../src/policy.js';
import { directory, round, nomination, readJson } from './helpers.js';

test('outbound: exact domain match only', () => {
  assert.equal(checkAddress('Alex.Rivera@Contoso.com').ok, true);
  for (const a of ['awards@contoso.com.example', 'x@mail.contoso.com', 'x@notcontoso.com', 'x@contoso-mail.example']) {
    assert.equal(checkAddress(a).reason, 'domain-not-allowed', a);
  }
  for (const a of ['a@b@contoso.com', 'Alex <alex@contoso.com>', 'alex@contoso.com, bad@x.example', 'no-at-sign']) {
    assert.equal(checkAddress(a).reason, 'invalid-address', a);
  }
  assert.equal(checkAddress('').reason, 'empty');
});

test('outbound: channels must be on the allow-list; unknown types and empty lists blocked', () => {
  const r = checkRecipients([{ type: 'teamsChannel', channel: 'Contoso-Values-Awards/Announcements' }, { type: 'teamsChannel', channel: 'general' }, { type: 'fax', address: '1' }]);
  assert.deepEqual(r.allowed, [{ type: 'teamsChannel', channel: 'contoso-values-awards/announcements' }]);
  assert.deepEqual(r.blocked.map((b) => b.reason), ['channel-not-allowed', 'unknown-recipient-type']);
  assert.equal(checkRecipients([]).blocked[0].reason, 'no-recipients');
});

test('outbound: too many recipients is refused, duplicates collapse', () => {
  const many = Array.from({ length: 51 }, (_, i) => `p${i}@contoso.com`);
  assert.equal(checkRecipients(many).blocked[0].reason, 'too-many-recipients');
  assert.equal(checkRecipients(['a@contoso.com', 'A@contoso.com']).allowed.length, 1);
});

const winner = { category: 'Customer First', nomineeUpn: 'alex.rivera@contoso.com', moderatorUpns: ['elena.rossi@contoso.com', 'mateo.silva@contoso.com'] };
const citation = { text: 'Alex found a missing parcel for a customer.', check: { ok: true } };
const channel = { type: 'teamsChannel', channel: 'contoso-values-awards/announcements' };

test('publish gate: needs a winner, two moderators and a cleared citation', () => {
  assert.deepEqual(prepareAnnouncement({ winner: null, citation, recipients: [channel], directory, round }).reasons.map((r) => r.code), ['no-winner-decision']);
  assert.deepEqual(prepareAnnouncement({ winner: { ...winner, moderatorUpns: ['elena.rossi@contoso.com'] }, citation, recipients: [channel], directory, round }).reasons.map((r) => r.code), ['panel-decision-required']);
  assert.deepEqual(prepareAnnouncement({ winner, citation: { text: 'x', check: { ok: false } }, recipients: [channel], directory, round }).reasons.map((r) => r.code), ['citation-not-cleared']);
  const ok = prepareAnnouncement({ winner, citation, recipients: [channel, 'alex.rivera@contoso.com'], directory, round });
  assert.equal(ok.status, 'ready_to_send');
  assert.equal(ok.card.version, '1.5');
});

test('publish gate: one blocked recipient holds the whole announcement', () => {
  const r = prepareAnnouncement({ winner, citation, recipients: [channel, 'friend@mail.example'], directory, round });
  assert.equal(r.status, 'held');
  assert.equal(r.recipients.allowed.length, 1);
  assert.equal(r.recipients.blocked[0].reason, 'domain-not-allowed');
});

test('manager card: no nomination text, no nominator, no flags', () => {
  const rec = { ...nomination(), status: 'awaiting_moderation', flags: [{ id: 'F1', category: 'health', text: 'surgery' }] };
  const n = prepareManagerNotification(rec, { directory, round });
  assert.equal(n.status, 'ready_to_send');
  assert.deepEqual(n.recipients.allowed, [{ type: 'teamsUser', upn: 'morgan.blake@contoso.com' }]);
  const json = JSON.stringify(n.card);
  assert.ok(!json.includes('parcel'));
  assert.ok(!json.includes('jordan'));
  assert.ok(!json.includes('surgery'));
  assert.ok(!json.toLowerCase().includes('flag'));
  assert.ok(json.includes('Alex Rivera'));
});

test('manager card: not sent for ineligible nominations or when there is no manager', () => {
  assert.equal(prepareManagerNotification({ ...nomination(), status: 'not_accepted' }, { directory, round }).status, 'not_sent');
  assert.equal(prepareManagerNotification({ ...nomination({ nomineeUpn: 'avery.walsh@contoso.com' }), status: 'awaiting_moderation' }, { directory, round }).reasons[0].code, 'no-manager');
});

test('manager card: programme URL is a placeholder by default', () => {
  const c = managerNotificationCard({ nominee: directory.get('alex.rivera@contoso.com'), category: 'Customer First', round, programme: 'Contoso Values Awards', programmeUrl: '${{PROGRAMME_URL}}' });
  assert.equal(c.actions[0].url, '${{PROGRAMME_URL}}');
});

test('moderator card: shows flag categories and queue, never the text', () => {
  const rec = { ...nomination(), queue: 'flagged_review', flags: [{ id: 'F1', category: 'customer_pii', text: '0412 345 678' }], ai: { status: 'invalid_output' } };
  const json = JSON.stringify(moderatorCard({ record: rec, nominee: directory.get(rec.nomineeUpn), queueUrl: '${{QUEUE_URL}}' }));
  assert.ok(json.includes('customer pii'));
  assert.ok(json.includes('Unavailable'));
  assert.ok(!json.includes('0412'));
  assert.ok(!json.includes('parcel'));
});

test('nominator feedback: reason and suggestion go to the nominator only', () => {
  const f = prepareNominatorFeedback({ ...nomination() }, { reason: 'Add one example.', suggestion: 'Say what happened next.' });
  assert.equal(f.status, 'ready_to_send');
  assert.deepEqual(f.recipients.allowed, [{ type: 'teamsUser', upn: 'jordan.lee@contoso.com' }]);
  assert.match(f.message, /Add one example\./);
});

const agg = readJson('examples', 'round-q4-aggregate.json');
const rows = expandGroups(agg.groups);

test('fairness: totals exclude nominations that were not accepted', () => {
  const r = fairnessReport({ nominations: rows, headcount: agg.headcount });
  assert.deepEqual(r.totals, { nominations: 156, approved: 100, winners: 8 });
  assert.equal(rows.filter((x) => x.status === 'not_accepted').length, 5);
});

test('fairness: never-nominated, under-represented and no-winner groups are flagged', () => {
  const r = fairnessReport({ nominations: rows, headcount: agg.headcount });
  const flags = r.flags.map((f) => `${f.dimension}:${f.group}:${f.flag}`);
  assert.deepEqual(flags, [
    'team:Warehouse:under-represented',
    'team:Delivery:never-nominated',
    'team:Delivery:no-winners',
    'site:Northside Distribution Centre:under-represented',
    'shift:Evening:under-represented',
    'shift:Night:under-represented',
    'shift:Night:no-winners',
  ]);
});

test('fairness: small groups are suppressed, not shown', () => {
  const r = fairnessReport({ nominations: rows, headcount: agg.headcount });
  assert.deepEqual(r.dimensions.team.find((g) => g.group === 'Legal'), { group: 'Legal', suppressed: true });
  assert.equal(r.suppressedGroups, 1);
});

test('fairness: sensitive attributes are refused as dimensions and as input', () => {
  assert.throws(() => fairnessReport({ nominations: rows, headcount: agg.headcount, dimensions: ['gender'] }), FairnessInputError);
  assert.throws(() => fairnessReport({ nominations: [{ ...rows[0], age: 34 }], headcount: agg.headcount }), FairnessInputError);
  assert.throws(() => fairnessReport({ nominations: rows, headcount: { ...agg.headcount, ethnicity: { a: 10 } } }), FairnessInputError);
});

test('fairness: output has no person-level fields', () => {
  const text = JSON.stringify(fairnessReport({ nominations: rows, headcount: agg.headcount }));
  for (const k of ['upn', 'nominator', 'nominee', 'displayName', '@contoso.com']) assert.ok(!text.includes(k), k);
});

test('fairness: missing headcount and unknown groups are reported as data quality', () => {
  const r = fairnessReport({ nominations: [...rows, { team: 'Marketing', site: 'Head Office', shift: 'Day', roleLevel: 'Manager', status: 'approved' }], headcount: { team: agg.headcount.team } });
  assert.ok(r.dataQuality.some((d) => d.dimension === 'site'));
  assert.ok(r.dataQuality.some((d) => d.dimension === 'team' && d.message.includes('missing from headcount')));
});

test('fairness: winners cannot exceed approvals in an aggregate', () => {
  assert.throws(() => expandGroups([{ team: 'x', approved: 1, winners: 2 }]), FairnessInputError);
});

test('round summary: counts by value and team', () => {
  const s = roundSummary(rows);
  assert.equal(s.total, 156);
  assert.deepEqual(s.byCategory, { 'Customer First': 51, 'Team Player': 51, Innovation: 25, 'Safety Champion': 29 });
  assert.equal(s.byCategoryTeam['Safety Champion'].Safety, 10);
});

test('policy: frozen, so a change is a code change', () => {
  assert.ok(Object.isFrozen(DEFAULT_POLICY));
  assert.ok(Object.isFrozen(DEFAULT_POLICY.outbound));
  assert.deepEqual([...DEFAULT_POLICY.outbound.allowedDomains], ['contoso.com']);
});
