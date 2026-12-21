import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadScenarios, runScenario, checkExpectations } from '../src/scenarios.js';
import { directory } from './helpers.js';

const scenarios = loadScenarios();

test('there are at least twelve scenarios, each with a title and expectations', () => {
  assert.ok(scenarios.length >= 12);
  for (const s of scenarios) {
    assert.ok(s.title && s.description, s.file);
    assert.ok(Object.keys(s.expect ?? {}).length > 0, s.file);
    assert.equal(`${s.id}.json`, s.file);
  }
});

for (const s of scenarios) {
  test(`scenario ${s.id}`, async () => {
    const { outcome, state } = await runScenario(s);
    assert.deepEqual(checkExpectations(outcome, s.expect), []);
    // Invariants that hold in every scenario.
    for (const r of state.records.values()) {
      const decided = r.decisions.length;
      if (r.status === 'approved' || r.status === 'declined' || r.status === 'returned_to_nominator') assert.ok(decided >= 2, `${s.id} ${r.id} decided by ${decided}`);
      for (const f of r.flags.filter((x) => x.source === 'code')) assert.ok(f.id && f.reason, `${s.id} code flag without id or reason`);
      if (r.suggestedCitation?.text) assert.ok(!r.flags.some((f) => f.text && r.suggestedCitation.text.includes(f.text)));
    }
    if (state.announcement?.status === 'ready_to_send') {
      assert.ok(state.winner.moderatorUpns.length >= 2);
      assert.equal(state.announcement.recipients.blocked.length, 0);
    }
  });
}

test('scenario runner: unknown steps fail loudly', async () => {
  await assert.rejects(runScenario({ id: 'x', steps: [{ do: 'auto_approve' }] }), /Unknown step/);
});

test('directory: people lookup returns active people and minimal fields', () => {
  const r = directory.searchPeople('ol');
  assert.deepEqual(r, []);
  const alex = directory.searchPeople('alex');
  assert.deepEqual(alex.map((p) => p.displayName), ['Alex Rivera', 'Alex Chen']);
  assert.deepEqual(Object.keys(alex[0]).sort(), ['displayName', 'site', 'team', 'upn']);
  assert.deepEqual(directory.searchPeople('a'), []);
});
