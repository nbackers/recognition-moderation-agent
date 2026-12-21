#!/usr/bin/env node
/**
 * Builds demo/data.js and flows/cards/*.json from the synthetic fixtures by running the real
 * code: the scenarios, the fairness report, the card builders and the content floors. Nothing in
 * the demo is typed in by hand except the chat wording in the #copilot mock.
 *
 *   node scripts/build-demo-data.mjs          write the files
 *   node scripts/build-demo-data.mjs --check  fail if the files are out of date
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { loadFixtures, loadScenarios, runScenario, EXAMPLES_DIR } from '../src/scenarios.js';
import { createDirectory } from '../src/directory.js';
import { checkEligibility } from '../src/eligibility.js';
import { scanContent } from '../src/content.js';
import { moderatorCard } from '../src/cards.js';
import { checkConflict } from '../src/conflict.js';
import { fairnessReport, expandGroups, roundSummary } from '../src/fairness.js';
import { DEFAULT_POLICY } from '../src/policy.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LABEL = 'Illustrative mock rendered from synthetic fixtures - not a product screenshot';

const remapIds = (value, num) => JSON.parse(JSON.stringify(value).replace(/NOM-00(\d\d)/g, `NOM-${num}$1`));

export async function buildDemoData() {
  const fixtures = loadFixtures();
  const directory = createDirectory(fixtures.employees);
  const person = (upn) => {
    const e = directory.get(upn);
    return e ? { upn: e.upn, displayName: e.displayName, team: e.team, site: e.site, shift: e.shift, roleLevel: e.roleLevel } : { upn, displayName: upn };
  };
  const round = fixtures.round;

  const queue = [];
  const notAccepted = [];
  const nominations = {};
  const scenarios = [];
  let clean = null;
  let held = null;

  for (const s of loadScenarios()) {
    const num = s.file.slice(0, 2);
    const { state, outcome } = await runScenario(s, fixtures);
    scenarios.push({ id: s.id, title: s.title, file: s.file });
    if (num === '01') clean = state;
    if (num === '11') held = state;

    for (const r0 of state.records.values()) {
      const r = remapIds(r0, num);
      const attempts = remapIds(state.decisions.filter((d) => d.id === r0.id), num);
      const base = {
        id: r.id,
        scenario: s.title,
        nominee: person(r.nomineeUpn),
        nominator: person(r.nominatorUpn).displayName,
        category: r.category,
        submittedAt: r.submittedAt,
        source: r.source,
      };
      if (r.status === 'not_accepted') {
        notAccepted.push({ ...base, reasons: r.eligibility.reasons.map((x) => ({ code: x.code, message: x.message })) });
        continue;
      }
      queue.push({
        ...base,
        status: r.status,
        queue: r.queue,
        flags: r.flags.map((f) => ({ id: f.id, category: f.category, source: f.source, reason: f.reason, modelDisagreed: f.modelDisagreed, corroboratedByModel: f.corroboratedByModel })),
        ai: { status: r.ai.status, specificity: r.ai.reading?.specificity.score ?? null, alignment: r.ai.reading?.alignment.alignment ?? null, recommendation: r.ai.reading?.recommendation ?? null },
        decisions: attempts.map((d) => ({ moderator: person(d.moderator).displayName, ok: d.ok, errors: d.errors, decision: r.decisions.find((x) => x.moderatorUpn === d.moderator)?.decision ?? null })),
        panel: round.panel.map((m) => {
          const c = checkConflict(m, r0, { directory, panel: round.panel });
          return { moderator: person(m).displayName, ok: c.ok, conflicts: c.conflicts.map((x) => x.code) };
        }),
      });
      nominations[r.id] = {
        ...base,
        status: r.status,
        queue: r.queue,
        text: r.text,
        flags: r.flags.map(({ id, category, code, start, end, text, reason, source, corroboratedByModel, modelDisagreed, modelNote }) => ({ id, category, code, start, end, text, reason, source, corroboratedByModel, modelDisagreed, modelNote })),
        ai: { status: r.ai.status, attempts: r.ai.attempts.length, reading: r.ai.reading, attemptErrors: r.ai.attempts.filter((a) => !a.ok).map((a) => a.errors ?? []) },
        modelNotes: r.modelNotes,
        suggestedCitation: r.suggestedCitation,
        nominatorSuggestion: r.nominatorSuggestion,
        publicPreview: r.publicPreview,
        quality: r.quality,
        decisions: r.decisions.map((d) => ({ moderator: person(d.moderatorUpn).displayName, decision: d.decision, reason: d.reason, acknowledged: d.acknowledgedFlagIds })),
        events: r.events,
        customerDetailSentToModel: outcome.records[r0.id]?.customerDetailSentToModel ?? false,
      };
    }
  }

  // Cards, from scenario 01 (clean) and 11 (held), plus a moderator card for the health-detail nomination.
  const managerCard = clean.notifications.find((n) => n.card)?.card;
  const winnerCard = clean.announcement.card;
  const healthRecord = remapIds([...(await runScenario(loadScenarios().find((s) => s.file.startsWith('03')), fixtures)).state.records.values()][0], '03');
  const modCard = moderatorCard({ record: { ...healthRecord, status: 'awaiting_moderation' }, nominee: directory.get(healthRecord.nomineeUpn), queueUrl: '${{MODERATION_QUEUE_URL}}' });
  const cards = { 'manager-notification.json': managerCard, 'moderation-request.json': modCard, 'winner-announcement.json': winnerCard };

  // Fairness, from the aggregate round export.
  const agg = JSON.parse(readFileSync(join(EXAMPLES_DIR, 'round-q4-aggregate.json'), 'utf8'));
  const rows = expandGroups(agg.groups);
  const report = fairnessReport({ nominations: rows, headcount: agg.headcount });
  const summary = roundSummary(rows, { headcount: agg.headcount });
  const notAcceptedCount = rows.filter((r) => r.status === 'not_accepted').length;

  // Copilot mock: people lookup and the API's content check run on the conversation text.
  const nominator = person('jordan.lee@contoso.com');
  const matches = directory.searchPeople('Alex').map((p) => {
    const e = checkEligibility(
      { roundId: round.id, category: 'Customer First', nominatorUpn: nominator.upn, nomineeUpn: p.upn, submittedAt: '2026-11-20T10:15:00Z', text: 'x'.repeat(30) },
      { directory, round },
    );
    return { ...p, canBeNominated: e.eligible, reasons: e.reasons.map((x) => x.code) };
  });
  const userDetail =
    "On 14 November a customer's online order for a school uniform had gone missing two days before term started. She stayed back after her evening shift even though she has been off sick with her back all week, found the parcel in the returns cage, booked a same-day courier and followed up the next morning to confirm it had arrived. The customer wrote in to say it saved their week.";
  const draftCheck = scanContent(userDetail, { directory, nomineeUpn: 'alex.rivera@contoso.com' }).map((f) => ({ category: f.category, text: f.text, reason: f.reason }));
  const finalText = [...clean.records.values()][0].text;

  return {
    data: {
      label: LABEL,
      programme: DEFAULT_POLICY.programme,
      round: { id: round.id, name: round.name, closesAt: round.closesAt, panel: round.panel.map((u) => person(u)) },
      scenarios,
      queue,
      notAccepted,
      nominations,
      fairness: { note: agg.note, report, summary, notAccepted: notAcceptedCount, minGroupSize: DEFAULT_POLICY.fairness.minGroupSize },
      teams: {
        managerName: directory.managerOf('alex.rivera@contoso.com')?.displayName ?? null,
        managerCard,
        winnerCard,
        moderatorCard: modCard,
        held: { status: held.announcement.status, reasons: held.announcement.reasons, allowed: held.announcement.recipients.allowed, blocked: held.announcement.recipients.blocked, card: held.announcement.card },
        citation: { status: clean.citation.status, attempts: clean.citation.attempts.length },
      },
      copilot: {
        nominator: nominator.displayName,
        request: 'nominate Alex for Customer First, she stayed late to help a customer',
        matches,
        userDetail,
        draftCheck,
        finalText,
        category: 'Customer First',
        nominee: person('alex.rivera@contoso.com'),
        moderatorSummary: summary,
        moderatorFlags: report.flags.filter((f) => f.dimension === 'team' || f.dimension === 'shift'),
      },
    },
    cards,
  };
}

const serialiseData = (data) => `// Generated by scripts/build-demo-data.mjs from synthetic fixtures. Do not edit by hand.\nwindow.DEMO_DATA = ${JSON.stringify(data, null, 1)};\n`;
const serialiseCard = (card) => `${JSON.stringify(card, null, 2)}\n`;

export async function expectedFiles() {
  const { data, cards } = await buildDemoData();
  const files = { [join('demo', 'data.js')]: serialiseData(data) };
  for (const [name, card] of Object.entries(cards)) files[join('flows', 'cards', name)] = serialiseCard(card);
  return files;
}

const isMain = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const files = await expectedFiles();
  const check = process.argv.includes('--check');
  let stale = 0;
  for (const [rel, content] of Object.entries(files)) {
    const p = join(ROOT, rel);
    const current = existsSync(p) ? readFileSync(p, 'utf8') : null;
    if (check) {
      if (current !== content) {
        console.error(`out of date: ${rel}`);
        stale += 1;
      }
      continue;
    }
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, content, 'utf8');
    console.log(`wrote ${rel}`);
  }
  if (check && stale) {
    console.error('Run: npm run demo:data');
    process.exit(1);
  }
  if (check) console.log('demo data and card files are up to date');
}
