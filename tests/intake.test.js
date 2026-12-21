import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeCsvInput, parseCsv, neutraliseFormula, toCsv } from '../src/csv.js';
import { importCsv, intakeForm, cleanText, validateFields } from '../src/intake.js';
import { DEFAULT_POLICY } from '../src/policy.js';
import { CSV_HEADER, csvRow, round } from './helpers.js';

const row = (overrides = {}) => {
  const r = {
    submitted_at: '2026-11-20T09:00:00Z',
    round_id: round.id,
    category: 'Team Player',
    nominator_upn: 'jordan.lee@contoso.com',
    nominee_upn: 'sam.taylor@contoso.com',
    nomination_text: 'Sam covered the late shift twice this week so a colleague could look after family.',
    source: 'form',
    ...overrides,
  };
  return csvRow(Object.values(r));
};
const file = (...rows) => [CSV_HEADER, ...rows].join('\r\n');
const bytes = (s) => new Uint8Array(Buffer.from(s, 'utf8'));

test('decode: UTF-8 with a byte order mark is accepted and the mark removed', () => {
  const r = decodeCsvInput(new Uint8Array([0xef, 0xbb, 0xbf, ...Buffer.from('a,b')]));
  assert.equal(r.ok, true);
  assert.equal(r.text, 'a,b');
});

test('decode: UTF-16 is refused with a fix the person can act on', () => {
  const r = decodeCsvInput(new Uint8Array([0xff, 0xfe, 0x61, 0x00]));
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].code, 'unsupported-encoding');
  assert.match(r.errors[0].message, /CSV UTF-8/);
});

test('decode: invalid UTF-8 bytes are refused, not replaced silently', () => {
  const r = decodeCsvInput(new Uint8Array([0x61, 0xc3, 0x28]));
  assert.equal(r.errors[0].code, 'invalid-utf8');
});

test('parse: quoted commas, doubled quotes and embedded newlines', () => {
  const r = parseCsv('a,"b, c","say ""hi""","line\nbreak"\r\n1,2,3,4');
  assert.deepEqual(r.rows, [
    ['a', 'b, c', 'say "hi"', 'line\nbreak'],
    ['1', '2', '3', '4'],
  ]);
});

test('parse: an unterminated quote is a file error', () => {
  assert.equal(parseCsv('a,"b\n1,2').errors[0].code, 'unterminated-quote');
});

test('formula: = + - @ tab and full-width variants are neutralised', () => {
  for (const v of ['=1+1', '+SUM(A1)', '-2', '@cmd', '\t=x', '  =x', '\uFF1D1+1']) {
    assert.equal(neutraliseFormula(v).neutralised, true, v);
    assert.ok(neutraliseFormula(v).value.startsWith("'"), v);
  }
  assert.equal(neutraliseFormula('Sam was great').neutralised, false);
  assert.equal(neutraliseFormula('a-b').neutralised, false);
});

test('export: every cell neutralised and quoted where needed', () => {
  const out = toCsv([['=HYPERLINK("x")', 'plain', 'a,b']]);
  assert.equal(out, `"'=HYPERLINK(""x"")",plain,"a,b"`);
});

test('cleanText strips zero-width and control characters and normalises line endings', () => {
  assert.equal(cleanText(' Sam\u200B helped\r\nus\u0007 '), 'Sam helped\nus');
});

test('import: valid rows accepted with sequential ids', () => {
  const r = importCsv(bytes(file(row(), row({ nominee_upn: 'casey.nguyen@contoso.com' }))), { roundId: round.id });
  assert.equal(r.ok, true);
  assert.deepEqual(r.nominations.map((n) => n.id), ['NOM-0001', 'NOM-0002']);
  assert.equal(r.nominations[0].source, 'csv');
  assert.equal(r.summary.accepted, 2);
});

test('import: same nominee, nominator and round is a duplicate, case-insensitive', () => {
  const r = importCsv(file(row(), row({ nominator_upn: 'Jordan.Lee@Contoso.com', nomination_text: 'A second go at the same nomination for Sam.' })), { roundId: round.id });
  assert.deepEqual(r.rows.map((x) => x.status), ['accepted', 'duplicate']);
  assert.equal(r.rows[1].duplicateOf, 'NOM-0001');
});

test('import: missing columns refuse the whole file', () => {
  const r = importCsv('submitted_at,category\n2026-11-20,Team Player', { roundId: round.id });
  assert.equal(r.fileErrors[0].code, 'missing-columns');
});

test('import: duplicate column names refuse the file', () => {
  const r = importCsv(`${CSV_HEADER},category\n`, { roundId: round.id });
  assert.equal(r.fileErrors[0].code, 'duplicate-columns');
});

test('import: an empty file is a file error', () => {
  assert.equal(importCsv('', { roundId: round.id }).fileErrors[0].code, 'empty-file');
});

test('import: too many rows refuses the file', () => {
  const policy = { ...DEFAULT_POLICY, limits: { ...DEFAULT_POLICY.limits, rowsMax: 1 } };
  const r = importCsv(file(row(), row({ nominee_upn: 'casey.nguyen@contoso.com' })), { roundId: round.id, policy });
  assert.equal(r.fileErrors[0].code, 'too-many-rows');
});

test('import: one bad row does not block the batch', () => {
  const r = importCsv(file(row({ nomination_text: '' }), row({ nominee_upn: 'casey.nguyen@contoso.com' })), { roundId: round.id });
  assert.deepEqual(r.rows.map((x) => x.status), ['rejected', 'accepted']);
  assert.equal(r.rows[0].errors[0].code, 'missing-field');
});

test('import: wrong cell count is a row error', () => {
  const r = importCsv(file('2026-11-20T09:00:00Z,R-2026-Q4,Team Player'), { roundId: round.id });
  assert.equal(r.rows[0].errors[0].code, 'column-count');
});

test('import: unknown extra columns are ignored and reported', () => {
  const r = importCsv(`${CSV_HEADER},employee_age\n${row()},42`, { roundId: round.id });
  assert.deepEqual(r.ignoredColumns, ['employee_age']);
  assert.equal(r.nominations[0].employee_age, undefined);
});

test('validate: max lengths, invalid UPN, unknown category, round mismatch, bad date', () => {
  const r = validateFields(
    {
      submitted_at: 'yesterday',
      round_id: 'R-2025-Q1',
      category: 'Best Dressed',
      nominator_upn: 'not an email',
      nominee_upn: `${'a'.repeat(250)}@contoso.com`,
      nomination_text: 'x'.repeat(2001),
    },
    { roundId: round.id },
  );
  const codes = r.errors.map((e) => e.code);
  for (const c of ['invalid-date', 'round-mismatch', 'unknown-category', 'invalid-upn', 'field-too-long', 'text-too-long']) assert.ok(codes.includes(c), c);
});

test('validate: text shorter than the minimum is rejected', () => {
  const r = validateFields({ submitted_at: '2026-11-20', round_id: round.id, category: 'Team Player', nominator_upn: 'a@contoso.com', nominee_upn: 'b@contoso.com', nomination_text: 'Great job' }, { roundId: round.id });
  assert.deepEqual(r.errors.map((e) => e.code), ['text-too-short']);
});

test('import: formula cells kept as text with a warning and counted', () => {
  const r = importCsv(file(row({ nomination_text: '=HYPERLINK("https://example.invalid","Sam helped everyone on the late shift")' })), { roundId: round.id });
  assert.equal(r.summary.neutralisedCells, 1);
  assert.ok(r.nominations[0].text.startsWith("'="));
  assert.deepEqual(r.nominations[0].warnings, ['formula-neutralised']);
});

test('form intake: duplicate of an existing nomination is reported, not added', () => {
  const first = intakeForm({ submittedAt: '2026-11-20T09:00:00Z', category: 'Team Player', nominatorUpn: 'jordan.lee@contoso.com', nomineeUpn: 'sam.taylor@contoso.com', text: 'Sam covered two late shifts this week for the team.' }, { roundId: round.id, id: 'NOM-0001' });
  assert.equal(first.ok, true);
  const again = intakeForm({ submittedAt: '2026-11-21T09:00:00Z', category: 'Innovation', nominatorUpn: 'jordan.lee@contoso.com', nomineeUpn: 'SAM.TAYLOR@contoso.com', text: 'Sam also improved the rota spreadsheet for everyone.' }, { roundId: round.id, id: 'NOM-0002', existing: [first.nomination] });
  assert.equal(again.status, 'duplicate');
  assert.equal(again.duplicateOf, 'NOM-0001');
});
