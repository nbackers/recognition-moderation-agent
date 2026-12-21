/**
 * CSV handling for nomination exports and form downloads.
 *
 * Three concerns, all deterministic:
 *   - encoding: accept UTF-8 (with or without a byte order mark), refuse anything else loudly
 *   - parsing: RFC 4180 quoting, embedded commas, quotes and newlines
 *   - formula injection: a cell that starts with = + - @ (or a tab or carriage return) is treated
 *     by spreadsheet tools as a formula. Neutralise it by prefixing an apostrophe, on the way in
 *     and again on the way out, so a nomination cannot run anything in a moderator's spreadsheet.
 */

const FORMULA_START = /^[\t\r]|^\s*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/;

/**
 * @param {string | Uint8Array} input
 * @returns {{ ok: boolean, text: string, errors: Array<{ code: string, message: string }> }}
 */
export function decodeCsvInput(input) {
  if (typeof input === 'string') {
    return { ok: true, text: input.replace(/^\uFEFF/, ''), errors: [] };
  }
  if (!(input instanceof Uint8Array)) {
    return { ok: false, text: '', errors: [{ code: 'no-input', message: 'No file content was supplied.' }] };
  }
  const b = input;
  if ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff)) {
    return {
      ok: false,
      text: '',
      errors: [{ code: 'unsupported-encoding', message: 'The file is UTF-16. Save it as "CSV UTF-8" and import again.' }],
    };
  }
  const start = b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? 3 : 0;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(start));
    return { ok: true, text, errors: [] };
  } catch {
    return {
      ok: false,
      text: '',
      errors: [{ code: 'invalid-utf8', message: 'The file is not valid UTF-8. Save it as "CSV UTF-8" and import again.' }],
    };
  }
}

/**
 * RFC 4180 parser. Returns rows of raw cell strings. An unterminated quote is a file error.
 * @param {string} text
 */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  let i = 0;
  const s = String(text ?? '');
  while (i < s.length) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      cell += c;
      i += 1;
      continue;
    }
    if (c === '"' && cell === '') {
      inQuotes = true;
      i += 1;
    } else if (c === ',') {
      row.push(cell);
      cell = '';
      i += 1;
    } else if (c === '\r' || c === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += c === '\r' && s[i + 1] === '\n' ? 2 : 1;
    } else {
      cell += c;
      i += 1;
    }
  }
  if (inQuotes) {
    return { ok: false, rows: [], errors: [{ code: 'unterminated-quote', message: 'A quoted cell is not closed.' }] };
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  const nonEmpty = rows.filter((r) => !(r.length === 1 && r[0].trim() === ''));
  return { ok: true, rows: nonEmpty, errors: [] };
}

/** @returns {{ value: string, neutralised: boolean }} */
export function neutraliseFormula(value) {
  const v = String(value ?? '');
  if (FORMULA_START.test(v)) return { value: `'${v}`, neutralised: true };
  return { value: v, neutralised: false };
}

/** Serialise rows for export. Every cell is neutralised and quoted where needed. */
export function toCsv(rows) {
  return rows
    .map((r) =>
      r
        .map((cell) => {
          const { value } = neutraliseFormula(cell);
          return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
        })
        .join(','),
    )
    .join('\r\n');
}
