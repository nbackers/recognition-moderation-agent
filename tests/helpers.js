import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDirectory } from '../src/directory.js';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const readJson = (...p) => JSON.parse(readFileSync(join(ROOT, ...p), 'utf8'));
export const readText = (...p) => readFileSync(join(ROOT, ...p), 'utf8');

export const employees = readJson('examples', 'directory.json');
export const round = readJson('examples', 'round.json');
export const directory = createDirectory(employees);
export const panel = round.panel;

export function nomination(overrides = {}) {
  return {
    id: 'NOM-0001',
    roundId: round.id,
    category: 'Customer First',
    nominatorUpn: 'jordan.lee@contoso.com',
    nomineeUpn: 'alex.rivera@contoso.com',
    text: 'Alex stayed back after her shift to find a missing parcel and booked a same-day courier for the customer.',
    submittedAt: '2026-11-20T10:00:00.000Z',
    source: 'assistant',
    ...overrides,
  };
}

export function analystReading(overrides = {}) {
  return {
    nomination_id: 'NOM-0001',
    value_alignment: { category: 'Customer First', alignment: 'strong', rationale: 'Specific help for a customer.' },
    specificity: { score: 4, reason: 'Clear action and outcome.', suggested_improvement: null },
    content_flags: [],
    code_flag_assessments: [],
    suggested_citation: 'Alex stayed back to find a missing parcel and booked a same-day courier.',
    recommendation: 'ready_for_panel',
    ...overrides,
  };
}

export const CSV_HEADER = 'submitted_at,round_id,category,nominator_upn,nominee_upn,nomination_text,source';
export const csvRow = (cells) => cells.map((c) => (/[",\r\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',');
