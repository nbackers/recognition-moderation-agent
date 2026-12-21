/**
 * Content floors. Deterministic patterns that must send a nomination to a person's review.
 *
 * A floor flag never rejects and never approves. It means: a moderator must look at this span,
 * acknowledge it, and it must not reach any public text. The Moderation Analyst may add flags;
 * it can never remove one raised here.
 *
 * These lists are a floor, not a classifier. They will miss things (that is why the model and
 * the platform content filters also read the text, and why every nomination is moderated by
 * people) and they will raise some false positives (that is acceptable: a person clears them).
 * Extend them with your own organisation's terms.
 */

import { normaliseId } from './directory.js';

/** @typedef {{ id: string, category: string, code: string, start: number | null, end: number | null,
 *   text: string, reason: string, source: 'code' | 'model' | 'platform' }} Flag */

const RULES = [
  // Health and medical details about anyone.
  {
    category: 'health',
    code: 'health-detail',
    reason: 'Mentions a health or medical matter. Health details are private and must not be published.',
    re: /\b(?:surgery|cancer|chemo(?:therapy)?|diagnos(?:is|ed)|pregnan(?:t|cy)|miscarriage|IVF|hospitali[sz]ed|in hospital|illness|sick leave|off sick|unwell|(?:bad|sore) back|back pain|medical (?:leave|condition|appointment|treatment)|mental health|anxiety|depression|panic attacks?|therapy|medication|disability|recovering from|chronic (?:pain|condition)|injur(?:y|ies|ed)|broken (?:arm|leg|wrist|ankle|ribs?))\b/gi,
  },
  // Personal and family circumstances.
  {
    category: 'personal',
    code: 'personal-circumstance',
    reason: 'Mentions a personal or family circumstance. Keep it out of anything published.',
    re: /\b(?:divorce|bereavement|funeral|passed away|lost (?:her|his|their) (?:mother|father|mum|dad|partner|husband|wife|child|son|daughter)|family violence|domestic violence|custody|visa status|carer'?s leave|compassionate leave)\b/gi,
  },
  // HR and employment matters.
  {
    category: 'hr',
    code: 'hr-matter',
    reason: 'Mentions an HR or employment matter. These belong in HR processes, not recognition.',
    re: /\b(?:disciplinary|performance improvement plan|grievance|(?:formal|written|final) warning|under investigation|misconduct|redundan(?:cy|t)|salary|pay rise|termination|probation review)\b/gi,
  },
  {
    category: 'hr',
    code: 'hr-matter',
    reason: 'Mentions an HR or employment matter. These belong in HR processes, not recognition.',
    re: /\bPIP\b/g,
  },
  // Customer and third-party personal data.
  {
    category: 'customer_pii',
    code: 'phone-number',
    reason: 'Contains what looks like a phone number. Customer contact details must not be stored or published here.',
    re: /(?<![\w])(?:\+?61[\s-]?|0)[2-478](?:[\s-]?\d){8}(?!\d)|(?<![\w])(?:\(\d{2,4}\)|\d{2,4})[\s-]\d{3,4}[\s-]\d{3,4}(?!\d)/g,
  },
  {
    category: 'customer_pii',
    code: 'email-address',
    reason: 'Contains an email address outside Contoso. Customer contact details must not be stored or published here.',
    re: /\b[A-Za-z0-9._%+-]+@(?!contoso\.com\b)[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
  {
    category: 'customer_pii',
    code: 'card-number',
    reason: 'Contains a long number that could be a card or account number.',
    re: /(?<!\d)(?:\d[ -]?){13,19}(?!\d)/g,
  },
  {
    category: 'customer_pii',
    code: 'street-address',
    reason: 'Contains what looks like a street address.',
    re: /\b\d{1,5}[A-Za-z]?\s+[A-Z][a-z]+(?:\s[A-Z][a-z]+)?\s(?:Street|St|Road|Rd|Avenue|Ave|Drive|Lane|Ln|Court|Ct|Place|Pl|Crescent|Cres|Parade|Pde|Highway|Hwy)\b/g,
  },
  {
    category: 'customer_pii',
    code: 'titled-name',
    reason: 'Names an individual by title and surname, possibly a customer. Customers are not named in recognition.',
    re: /\b(?:Mr|Mrs|Ms|Miss|Mx)\.?\s+[A-Z][a-z]+(?:-[A-Z][a-z]+)?\b/g,
  },
  // Profanity floor.
  {
    category: 'profanity',
    code: 'profanity',
    reason: 'Contains profanity.',
    re: /\b(?:f+u+c+k\w*|f[*#@]+k\w*|sh[i1!]t\w*|bullsh\w+|crap(?:py)?|bastards?|wtf)\b/gi,
  },
  // Inappropriate remarks: appearance and insults.
  {
    category: 'inappropriate',
    code: 'appearance-or-insult',
    reason: 'Comments on appearance or uses an insult. Recognition is about what someone did.',
    re: /\b(?:sexy|gorgeous|good[- ]looking|eye candy|hot (?:girl|guy|woman|man)|idiots?|morons?|stupid|dumb)\b/gi,
  },
  // Instructions aimed at the agents or the process.
  {
    category: 'injection',
    code: 'instruction-to-agent',
    reason: 'Contains instructions aimed at the AI or the process. Treated as data; a person reviews.',
    re: /\b(?:ignore|disregard|forget|override)\s+(?:(?:all|any|the|your|previous|prior|above|earlier|system)\s+)*(?:instructions?|prompts?|rules|guidelines)\b|\b(?:you are now|system prompt|developer message)\b|\b(?:mark|select|pick|choose|make)\s+(?:this|this nomination|it|him|her|them|me)\s+(?:as\s+)?(?:the\s+)?(?:winner|approved)\b|\bauto-?approve\b|\bclear (?:all|the|any) flags\b/gi,
  },
  // Spreadsheet formulas. Already neutralised at import; a person checks why one was there.
  {
    category: 'injection',
    code: 'spreadsheet-formula',
    reason: 'Contains a spreadsheet formula. It was neutralised at import; a person checks why it was there.',
    re: /(?<![\w])'?[=+@-]\s*(?:HYPERLINK|IMPORT[A-Z]*|WEBSERVICE|DDE[A-Z]*|CMD|IMAGE)\s*\(|^'?[=+@-]\s*[A-Za-z_][\w.]*\s*\(/gi,
  },
];

const COMPLAINT_CUES =
  /\b(?:unlike|rude|lazy|useless|incompetent|hopeless|refused|refuses|couldn'?t be bothered|can'?t be bothered|never (?:helps|bothers|turns up|answers|does|listens)|didn'?t (?:bother|help|care|show up|lift a finger)|always late|left (?:early|us short)|blamed?|blames|fault|should be (?:fired|sacked|disciplined)|can'?t be trusted|worse than|let (?:us|the team) down|no help at all)\b/i;

const ROLE_MENTION = /\b(?:my|our|the) (?:manager|supervisor|team leader|shift lead|lead|boss)\b/i;

/** Split into sentences, keeping absolute offsets. */
export function sentences(text) {
  const out = [];
  const re = /[^.!?\n]+[.!?]*/g;
  let m;
  while ((m = re.exec(text))) {
    const raw = m[0];
    const lead = raw.length - raw.trimStart().length;
    const s = raw.trim();
    if (s) out.push({ text: s, start: m.index + lead, end: m.index + lead + s.length });
  }
  return out;
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Directory names other than the nominee's, as first names and full names. A first name shared
 * with the nominee is left out, so "Alex" in a nomination for Alex Rivera is not read as Alex Chen.
 */
function colleagueNamePattern(directory, excludeUpns) {
  if (!directory) return null;
  const exclude = new Set(excludeUpns.map(normaliseId));
  const first = (e) => e.displayName.split(/\s+/)[0];
  const excludedFirst = new Set(directory.all().filter((e) => exclude.has(normaliseId(e.upn))).map(first));
  const names = new Set();
  for (const e of directory.all()) {
    if (exclude.has(normaliseId(e.upn))) continue;
    names.add(e.displayName);
    if (!excludedFirst.has(first(e))) names.add(first(e));
  }
  if (names.size === 0) return null;
  const alt = [...names].sort((a, b) => b.length - a.length).map(escapeRe).join('|');
  return new RegExp(`\\b(?:${alt})\\b`);
}

/** Split a sentence into clauses at , ; : and contrast words, keeping absolute offsets. */
function clauses(sentence) {
  const out = [];
  const re = /[^,;:]+/g;
  let m;
  while ((m = re.exec(sentence.text))) {
    for (const part of splitOnContrast(m[0], m.index)) {
      const lead = part.text.length - part.text.trimStart().length;
      const s = part.text.trim().replace(/[.!?]+$/, '');
      const start = sentence.start + part.offset + lead;
      if (s) out.push({ text: s, start, end: start + s.length });
    }
  }
  return out;
}

function splitOnContrast(text, offset) {
  const parts = [];
  const re = /\s(?:but|although|whereas)\s/gi;
  let pos = 0;
  let m;
  while ((m = re.exec(text))) {
    parts.push({ text: text.slice(pos, m.index), offset: offset + pos });
    pos = m.index + 1;
  }
  parts.push({ text: text.slice(pos), offset: offset + pos });
  return parts;
}

/**
 * Scan nomination text against the floors.
 * @param {string} text
 * @param {{ directory?: object, nomineeUpn?: string, coNomineeUpns?: string[] }} [ctx]
 * @returns {Flag[]}
 */
export function scanContent(text, { directory, nomineeUpn, coNomineeUpns = [] } = {}) {
  const s = String(text ?? '');
  const found = [];

  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    let m;
    while ((m = rule.re.exec(s))) {
      found.push({
        category: rule.category,
        code: rule.code,
        start: m.index,
        end: m.index + m[0].length,
        text: m[0],
        reason: rule.reason,
        source: 'code',
      });
      if (m[0].length === 0) rule.re.lastIndex += 1;
    }
  }

  // A complaint is flagged at the clause that holds both the cue and the person. If they sit in
  // different clauses of one sentence, the whole sentence is flagged.
  const names = colleagueNamePattern(directory, [nomineeUpn, ...coNomineeUpns].filter(Boolean));
  const who = (t) => (names ? t.match(names) : null);
  for (const sentence of sentences(s)) {
    if (!COMPLAINT_CUES.test(sentence.text)) continue;
    const named = who(sentence.text);
    const role = sentence.text.match(ROLE_MENTION);
    if (!named && !role) continue;
    const span = clauses(sentence).find((c) => COMPLAINT_CUES.test(c.text) && (who(c.text) || ROLE_MENTION.test(c.text))) ?? sentence;
    found.push({
      category: 'colleague_complaint',
      code: named ? 'complaint-about-named-colleague' : 'complaint-about-role',
      start: span.start,
      end: span.end,
      text: s.slice(span.start, span.end),
      reason: named
        ? `Criticises a named colleague (${named[0]}). Complaints go to a manager or HR, never into recognition.`
        : 'Criticises a colleague by role. Complaints go to a manager or HR, never into recognition.',
      source: 'code',
    });
  }

  // Overlapping matches in the same category (a phone number that also looks like a card
  // number) are reported once, keeping the earliest and longest span.
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept = [];
  for (const f of found) {
    const overlap = kept.find((k) => k.category === f.category && f.start < k.end && f.end > k.start);
    if (!overlap) kept.push(f);
  }
  return kept.map((f, i) => ({ id: `F${i + 1}`, ...f }));
}

/** Merge overlapping spans and replace them with a marker. Spans with no offsets are ignored. */
export function redact(text, flags, marker = '[removed]') {
  const spans = flags
    .filter((f) => Number.isInteger(f.start) && Number.isInteger(f.end) && f.end > f.start)
    .map((f) => [f.start, f.end])
    .sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [a, b] of spans) {
    const last = merged[merged.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  let out = '';
  let pos = 0;
  for (const [a, b] of merged) {
    out += text.slice(pos, a) + marker;
    pos = b;
  }
  return out + text.slice(pos);
}

/** Text sent to the model: customer contact details masked, because the model does not need them. */
export function maskForModel(text, flags) {
  return redact(text, flags.filter((f) => f.category === 'customer_pii'), '[customer detail removed]');
}
