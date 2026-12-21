import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkEligibility, applyEligibility } from '../src/eligibility.js';
import { checkConflict } from '../src/conflict.js';
import { recordDecision, recordWinner, outcome } from '../src/decisions.js';
import { directory, round, panel, nomination } from './helpers.js';

const codes = (r) => r.reasons.map((x) => x.code);
const AT = '2026-12-10T09:00:00.000Z';

test('eligibility: a normal nomination is eligible', () => {
  assert.equal(checkEligibility(nomination(), { directory, round }).eligible, true);
});

test('eligibility: self-nomination, including by case and by id', () => {
  assert.deepEqual(codes(checkEligibility(nomination({ nomineeUpn: 'JORDAN.LEE@contoso.com' }), { directory, round })), ['self-nomination']);
  assert.deepEqual(codes(checkEligibility(nomination({ nomineeUpn: 'E012' }), { directory, round })), ['self-nomination']);
});

test('eligibility: inactive nominee and unknown nominator', () => {
  assert.ok(codes(checkEligibility(nomination({ nomineeUpn: 'ollie.grant@contoso.com' }), { directory, round })).includes('nominee-inactive'));
  assert.ok(codes(checkEligibility(nomination({ nominatorUpn: 'nobody@contoso.com' }), { directory, round })).includes('nominator-not-found'));
});

test('eligibility: inactive nominator cannot nominate', () => {
  const r = checkEligibility(nomination({ nominatorUpn: 'ollie.grant@contoso.com' }), { directory, round });
  assert.deepEqual(codes(r), ['nominator-inactive']);
});

test('eligibility: a panel member cannot be nominated in their round', () => {
  assert.deepEqual(codes(checkEligibility(nomination({ nomineeUpn: 'hana.sato@contoso.com' }), { directory, round })), ['nominee-on-panel']);
});

test('eligibility: outside the round dates', () => {
  assert.deepEqual(codes(checkEligibility(nomination({ submittedAt: '2026-12-19T00:00:01Z' }), { directory, round })), ['round-closed']);
  assert.deepEqual(codes(checkEligibility(nomination({ submittedAt: '2026-10-31T23:59:59Z' }), { directory, round })), ['round-closed']);
});

test('eligibility: one per nominator per category per round, first submitted wins', () => {
  const a = nomination({ id: 'NOM-0002', nomineeUpn: 'sam.taylor@contoso.com', submittedAt: '2026-11-21T10:00:00Z' });
  const b = nomination({ id: 'NOM-0001', submittedAt: '2026-11-22T10:00:00Z' });
  const c = nomination({ id: 'NOM-0003', nomineeUpn: 'casey.nguyen@contoso.com', category: 'Team Player', submittedAt: '2026-11-23T10:00:00Z' });
  const r = applyEligibility([b, a, c], { directory, round });
  assert.equal(r.get('NOM-0002').eligible, true);
  assert.deepEqual(codes(r.get('NOM-0001')), ['nominator-category-limit']);
  assert.equal(r.get('NOM-0001').earlierNomination, 'NOM-0002');
  assert.equal(r.get('NOM-0003').eligible, true);
});

test('conflict: same team, nominator, nominee, reporting line, not on panel', () => {
  const sub = { nominatorUpn: 'leo.fischer@contoso.com', nomineeUpn: 'zara.ahmed@contoso.com' };
  assert.deepEqual(checkConflict('leo.fischer@contoso.com', sub, { directory, panel }).conflicts.map((c) => c.code), ['moderator-is-nominator', 'same-team-as-nominee', 'manages-nominee']);
  assert.deepEqual(checkConflict('hana.sato@contoso.com', { nomineeUpn: 'alex.rivera@contoso.com' }, { directory, panel }).conflicts.map((c) => c.code), ['same-team-as-nominee']);
  assert.deepEqual(checkConflict('morgan.blake@contoso.com', { nomineeUpn: 'riley.park@contoso.com' }, { directory, panel }).conflicts.map((c) => c.code), ['not-on-panel']);
  assert.equal(checkConflict('elena.rossi@contoso.com', { nomineeUpn: 'alex.rivera@contoso.com' }, { directory, panel }).ok, true);
});

test('conflict: skip-level managers are in the reporting line', () => {
  const p = [...panel, 'avery.walsh@contoso.com'];
  const r = checkConflict('avery.walsh@contoso.com', { nomineeUpn: 'alex.rivera@contoso.com' }, { directory, panel: p });
  assert.deepEqual(r.conflicts.map((c) => c.code), ['manages-nominee']);
});

const record = (overrides = {}) => ({ ...nomination(), status: 'awaiting_moderation', flags: [], decisions: [], ...overrides });
const decide = (rec, moderatorUpn, decision, extra = {}) => recordDecision(rec, { moderatorUpn, decision, at: AT, ...extra }, { directory, panel });

test('decisions: two agreeing moderators approve; one leaves it awaiting a second', () => {
  const one = decide(record(), 'elena.rossi@contoso.com', 'approve');
  assert.equal(one.record.status, 'awaiting_second_moderator');
  const two = decide(one.record, 'mateo.silva@contoso.com', 'approve');
  assert.equal(two.record.status, 'approved');
  assert.equal(two.record.decisions.length, 2);
});

test('decisions: disagreement is a panel split, a third moderator settles it', () => {
  let r = decide(record(), 'elena.rossi@contoso.com', 'approve').record;
  r = decide(r, 'mateo.silva@contoso.com', 'return', { reason: 'Needs an example.' }).record;
  assert.equal(r.status, 'panel_split');
  r = decide(r, 'leo.fischer@contoso.com', 'approve').record;
  assert.equal(r.status, 'approved');
});

test('decisions: return and decline need a reason', () => {
  assert.deepEqual(decide(record(), 'elena.rossi@contoso.com', 'decline').errors.map((e) => e.code), ['reason-required']);
});

test('decisions: same moderator cannot decide twice, and records are not mutated', () => {
  const rec = record();
  const one = decide(rec, 'elena.rossi@contoso.com', 'approve');
  assert.equal(rec.decisions.length, 0);
  assert.deepEqual(decide(one.record, 'Elena.Rossi@contoso.com', 'approve').errors.map((e) => e.code), ['already-decided']);
});

test('decisions: flagged nominations need every flag acknowledged', () => {
  const rec = record({ flags: [{ id: 'F1', category: 'health' }, { id: 'F2', category: 'hr' }] });
  assert.deepEqual(decide(rec, 'elena.rossi@contoso.com', 'approve', { acknowledgedFlagIds: ['F1'] }).errors.map((e) => e.code), ['flags-not-acknowledged']);
  assert.equal(decide(rec, 'elena.rossi@contoso.com', 'approve', { acknowledgedFlagIds: ['F1', 'F2'] }).ok, true);
});

test('decisions: a conflicted moderator is refused; final records cannot be changed', () => {
  assert.deepEqual(decide(record(), 'hana.sato@contoso.com', 'approve').errors.map((e) => e.code), ['same-team-as-nominee']);
  assert.deepEqual(decide(record({ status: 'approved' }), 'elena.rossi@contoso.com', 'decline', { reason: 'x' }).errors.map((e) => e.code), ['already-final']);
  assert.deepEqual(decide(record(), 'elena.rossi@contoso.com', 'publish').errors.map((e) => e.code), ['unknown-decision']);
});

test('outcome: no decisions is awaiting moderation', () => {
  assert.equal(outcome([]), 'awaiting_moderation');
});

test('winner: needs two distinct, unconflicted moderators and an approved nomination', () => {
  const approved = record({ status: 'approved' });
  const ctx = { records: [approved], directory, panel };
  const ok = recordWinner({ category: 'Customer First', nomineeUpn: 'alex.rivera@contoso.com', moderatorUpns: ['elena.rossi@contoso.com', 'mateo.silva@contoso.com'], at: AT }, ctx);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.winner.approvedNominationIds, ['NOM-0001']);
  const conflicted = recordWinner({ category: 'Customer First', nomineeUpn: 'alex.rivera@contoso.com', moderatorUpns: ['elena.rossi@contoso.com', 'hana.sato@contoso.com'], at: AT }, ctx);
  assert.deepEqual(conflicted.errors.map((e) => e.code), ['same-team-as-nominee', 'two-moderators-required']);
  const wrongCategory = recordWinner({ category: 'Innovation', nomineeUpn: 'alex.rivera@contoso.com', moderatorUpns: ['elena.rossi@contoso.com', 'mateo.silva@contoso.com'], at: AT }, ctx);
  assert.deepEqual(wrongCategory.errors.map((e) => e.code), ['no-approved-nomination']);
});
