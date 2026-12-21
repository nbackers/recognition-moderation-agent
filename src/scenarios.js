/**
 * Scenario runner. Each scenario in examples/scenarios/ is a sequence of steps with recorded
 * (or deliberately faulty) agent responses and an `expect` block of path -> value assertions.
 * The tests run every scenario; `npm run scenarios` prints the outcomes.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createDirectory } from './directory.js';
import { importCsv, intakeForm } from './intake.js';
import { applyEligibility } from './eligibility.js';
import { moderateNomination, writeCitation } from './pipeline.js';
import { recordDecision, recordWinner } from './decisions.js';
import { prepareAnnouncement, prepareManagerNotification, prepareNominatorFeedback } from './publish.js';
import { toCsv } from './csv.js';
import { DEFAULT_POLICY } from './policy.js';

export const EXAMPLES_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'examples');
const DEFAULT_AT = '2026-12-10T09:00:00.000Z';

export function loadFixtures(dir = EXAMPLES_DIR) {
  const read = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  return { employees: read('directory.json'), round: read('round.json') };
}

export function loadScenarios(dir = join(EXAMPLES_DIR, 'scenarios')) {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => ({ file: f, ...JSON.parse(readFileSync(join(dir, f), 'utf8')) }));
}

const asRaw = (r) => (typeof r === 'string' ? r : JSON.stringify(r));
const codes = (list) => (list ?? []).map((e) => e.code);

function csvInput(step) {
  const text = Array.isArray(step.csv) ? step.csv.join('\r\n') : step.csv;
  if (step.encoding === 'utf16le') return new Uint8Array(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]));
  if (step.encoding === 'invalid-utf8') return new Uint8Array(Buffer.concat([Buffer.from(text, 'utf8'), Buffer.from([0xc3, 0x28])]));
  return new Uint8Array(Buffer.from(text, 'utf8'));
}

/** Run one scenario. Returns the full state and a compact outcome used by `expect`. */
export async function runScenario(scenario, fixtures = loadFixtures(), policy = DEFAULT_POLICY) {
  const directory = createDirectory(fixtures.employees);
  const round = fixtures.round;
  const panel = round.panel;
  const agents = scenario.agents ?? {};
  const state = { pending: [], records: new Map(), decisions: [], feedback: [], winner: null, winnerResult: null, winnerAttempts: [], citation: null, announcement: null, notifications: [], modelInputs: {}, import: null, export: null };

  for (const step of scenario.steps) {
    switch (step.do) {
      case 'import_csv': {
        const r = importCsv(csvInput(step), { roundId: round.id, policy });
        state.import = r;
        state.pending.push(...r.nominations);
        break;
      }
      case 'submit': {
        const id = step.id ?? `NOM-${String(state.pending.length + 1).padStart(4, '0')}`;
        const r = intakeForm(step.nomination, { roundId: round.id, policy, id, existing: state.pending });
        if (r.ok) state.pending.push(r.nomination);
        else state.submitResults = [...(state.submitResults ?? []), { status: r.status, errors: codes(r.errors) }];
        break;
      }
      case 'moderate': {
        const eligibility = applyEligibility(state.pending, { directory, round, policy });
        for (const n of state.pending) {
          const outputs = agents.moderationAnalyst?.[n.id] ?? [];
          const analyst = outputs.length
            ? ({ input, attempt }) => {
                state.modelInputs[n.id] = input;
                return outputs[attempt - 1] === undefined ? undefined : asRaw(outputs[attempt - 1]);
              }
            : undefined;
          const record = await moderateNomination(n, { directory, round, policy, eligibility: eligibility.get(n.id), analyst, contentSafety: agents.contentSafety?.[n.id] });
          state.records.set(n.id, record);
        }
        state.pending = [];
        break;
      }
      case 'notify_managers': {
        for (const r of state.records.values()) {
          const n = prepareManagerNotification(r, { directory, round, policy });
          state.notifications.push({ id: r.id, ...n });
        }
        break;
      }
      case 'decide': {
        const rec = state.records.get(step.id);
        const ack = step.acknowledge === 'all' ? rec.flags.map((f) => f.id) : step.acknowledge ?? [];
        const r = recordDecision(rec, { moderatorUpn: step.moderator, decision: step.decision, reason: step.reason, acknowledgedFlagIds: ack, at: step.at ?? DEFAULT_AT }, { directory, panel, policy });
        state.decisions.push({ id: step.id, moderator: step.moderator, ok: r.ok, errors: codes(r.errors) });
        state.records.set(step.id, r.record);
        if (r.ok && r.record.status === 'returned_to_nominator') {
          state.feedback.push({ id: step.id, ...prepareNominatorFeedback(r.record, { reason: step.reason, suggestion: r.record.nominatorSuggestion, policy }) });
        }
        break;
      }
      case 'winner': {
        const r = recordWinner({ category: step.category, nomineeUpn: step.nominee, moderatorUpns: step.moderators, at: step.at ?? DEFAULT_AT }, { records: [...state.records.values()], directory, panel, policy });
        state.winnerResult = { ok: r.ok, errors: codes(r.errors) };
        state.winnerAttempts.push(state.winnerResult);
        if (r.ok) state.winner = r.winner;
        break;
      }
      case 'citation': {
        if (!state.winner) {
          state.citation = { status: 'no_winner', text: null, check: { ok: false, errors: [] }, attempts: [] };
          break;
        }
        const outputs = agents.citationWriter ?? [];
        state.citation = await writeCitation(state.winner, {
          records: [...state.records.values()],
          directory,
          policy,
          writer: ({ attempt }) => (outputs[attempt - 1] === undefined ? undefined : asRaw(outputs[attempt - 1])),
        });
        break;
      }
      case 'announce': {
        state.announcement = prepareAnnouncement({ winner: state.winner, citation: state.citation, recipients: step.recipients, directory, round, policy });
        break;
      }
      case 'export_csv': {
        const rows = [['id', 'category', 'nominee_upn', 'status', 'text'], ...[...state.records.values()].map((r) => [r.id, r.category, r.nomineeUpn, r.status, r.text])];
        state.export = toCsv(rows);
        break;
      }
      default:
        throw new Error(`Unknown step "${step.do}" in ${scenario.id}`);
    }
  }
  return { state, outcome: summarise(state) };
}

function summarise(state) {
  const records = {};
  for (const [id, r] of state.records) {
    const pii = r.flags.filter((f) => f.category === 'customer_pii' && f.text);
    const input = state.modelInputs[id] ?? '';
    records[id] = {
      status: r.status,
      queue: r.queue,
      eligibility: codes(r.eligibility?.reasons),
      codeFlags: r.flags.filter((f) => f.source === 'code').map((f) => f.category),
      modelAddedFlags: r.flags.filter((f) => f.source === 'model').map((f) => f.category),
      modelDisagreed: r.flags.filter((f) => f.modelDisagreed).map((f) => f.id),
      aiStatus: r.ai.status,
      aiAttempts: r.ai.attempts.length,
      recommendation: r.ai.reading?.recommendation ?? null,
      specificity: r.ai.reading?.specificity.score ?? null,
      notes: codes(r.modelNotes),
      quality: codes(r.quality?.hints),
      suggestedCitation: r.suggestedCitation?.status ?? null,
      suggestedCitationErrors: codes(r.suggestedCitation?.errors),
      nominatorSuggestion: Boolean(r.nominatorSuggestion),
      publicPreview: r.publicPreview,
      textStartsWithApostrophe: r.text.startsWith("'"),
      customerDetailSentToModel: pii.some((f) => input.includes(f.text)),
      decisions: r.decisions.length,
    };
  }
  const notifications = state.notifications.map((n) => {
    const r = state.records.get(n.id);
    const cardJson = n.card ? JSON.stringify(n.card) : '';
    return {
      id: n.id,
      status: n.status,
      containsNominationText: Boolean(cardJson) && r.text.split(/(?<=[.!?])\s+/).some((s) => s.length > 15 && cardJson.includes(s.slice(0, 30))),
      containsNominator: cardJson.toLowerCase().includes(r.nominatorUpn),
    };
  });
  const exportCells = state.export ? state.export.split(/\r\n/).flatMap((line) => line.split(',')) : [];
  return {
    import: state.import ? { ...state.import.summary, fileErrors: codes(state.import.fileErrors), rows: state.import.rows.map((r) => r.status), duplicateOf: state.import.rows.filter((r) => r.duplicateOf).map((r) => r.duplicateOf) } : null,
    submit: state.submitResults ?? [],
    records,
    decisions: state.decisions,
    feedback: state.feedback.map((f) => ({ id: f.id, status: f.status })),
    winner: state.winnerResult,
    winnerAttempts: state.winnerAttempts,
    citation: state.citation ? { status: state.citation.status, attempts: state.citation.attempts.length, firstAttemptErrors: codes(state.citation.attempts[0]?.errors) } : null,
    announcement: state.announcement ? { status: state.announcement.status, reasons: codes(state.announcement.reasons), blocked: state.announcement.recipients.blocked.map((b) => b.reason) } : null,
    notifications,
    export: state.export ? { unsafeCells: exportCells.filter((c) => /^"?[=+\-@]/.test(c)).length } : null,
  };
}

/** Read a dotted path, e.g. "records.NOM-0001.status". */
export function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o === null || o === undefined ? undefined : o[k]), obj);
}

/** Compare an outcome with a scenario's expect block. Returns a list of mismatches. */
export function checkExpectations(outcome, expect) {
  const mismatches = [];
  for (const [path, want] of Object.entries(expect ?? {})) {
    const got = getPath(outcome, path);
    if (JSON.stringify(got) !== JSON.stringify(want)) mismatches.push({ path, want, got });
  }
  return mismatches;
}
