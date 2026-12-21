#!/usr/bin/env node
/**
 * Shape and hygiene checks for the repo. Zero dependencies. Shape only: it does not package,
 * sideload or call anything.
 *
 *   - every JSON file parses
 *   - the app manifest, declarative agent, plugin and OpenAPI description reference each other
 *     consistently, and the instructions fit the character limit
 *   - identifiers in the app package are placeholders, not real ids
 *   - nothing that looks like a private key, connection-string key or token
 *   - no em dashes in text files
 *   - email addresses are @contoso.com or on a reserved .example / .invalid domain (tests excepted)
 *   - every doc in docs/ carries a "Last reviewed" line
 *   - no semicolons in mermaid sequenceDiagram messages
 */

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'build', 'dist']);
const TEXT_EXT = new Set(['.md', '.json', '.js', '.mjs', '.py', '.yml', '.yaml', '.html', '.css', '.ps1', '.txt', '.sample', '']);
const errors = [];
const fail = (file, message) => errors.push(`${relative(ROOT, file).replace(/\\/g, '/')}: ${message}`);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const files = walk(ROOT);
const rel = (p) => relative(ROOT, p).replace(/\\/g, '/');
const read = (p) => readFileSync(p, 'utf8');

// JSON parses.
for (const f of files.filter((p) => extname(p) === '.json')) {
  try {
    JSON.parse(read(f));
  } catch (e) {
    fail(f, `invalid JSON (${e.message})`);
  }
}

// App package consistency.
const app = join(ROOT, 'appPackage');
const manifest = JSON.parse(read(join(app, 'manifest.json')));
if (!/^\$\{\{[A-Z0-9_]+\}\}$/.test(manifest.id)) fail(join(app, 'manifest.json'), 'id must be a ${{PLACEHOLDER}}');
for (const da of manifest.copilotAgents?.declarativeAgents ?? []) {
  const daPath = join(app, da.file);
  if (!existsSync(daPath)) {
    fail(join(app, 'manifest.json'), `declarative agent file ${da.file} not found`);
    continue;
  }
  const agent = JSON.parse(read(daPath));
  const m = /^\$\[file\('(.+)'\)\]$/.exec(agent.instructions ?? '');
  const instructions = m ? join(app, m[1]) : null;
  if (!instructions || !existsSync(instructions)) fail(daPath, 'instructions file not found');
  else if (read(instructions).length > 8000) fail(instructions, 'instructions longer than 8,000 characters');
  for (const action of agent.actions ?? []) {
    const pluginPath = join(app, action.file);
    if (!existsSync(pluginPath)) {
      fail(daPath, `action file ${action.file} not found`);
      continue;
    }
    const plugin = JSON.parse(read(pluginPath));
    const fns = (plugin.functions ?? []).map((f) => f.name).sort();
    for (const rt of plugin.runtimes ?? []) {
      const run = [...(rt.run_for_functions ?? [])].sort();
      if (JSON.stringify(run) !== JSON.stringify(fns)) fail(pluginPath, 'run_for_functions does not match functions');
      const specPath = join(app, rt.spec?.url ?? '');
      if (!existsSync(specPath)) {
        fail(pluginPath, `OpenAPI file ${rt.spec?.url} not found`);
        continue;
      }
      const ops = [...read(specPath).matchAll(/operationId:\s*(\S+)/g)].map((x) => x[1]).sort();
      if (JSON.stringify(ops) !== JSON.stringify(fns)) fail(specPath, `operationIds ${ops.join(', ')} do not match plugin functions ${fns.join(', ')}`);
      if (!/\$\{\{OAUTH_REFERENCE_ID\}\}/.test(JSON.stringify(rt.auth ?? {}))) fail(pluginPath, 'auth reference_id must be a placeholder');
    }
  }
}

// Hygiene over text files.
const GUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const SECRET = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(AccountKey|SharedAccessKey)=[A-Za-z0-9+/=]{20,}/,
  /\b(client_?secret|api_?key|password)\s*[:=]\s*["'][^"'$<{\s]{8,}["']/i,
  /\bsk-[A-Za-z0-9]{20,}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/,
];
for (const f of files.filter((p) => TEXT_EXT.has(extname(p)))) {
  const r = rel(f);
  const text = read(f);
  if (text.includes('\u2014')) fail(f, 'contains an em dash');
  if ((r.startsWith('appPackage/') || r.startsWith('env/')) && GUID.test(text)) fail(f, 'contains what looks like a real id (GUID)');
  if (r !== 'scripts/validate.mjs' && SECRET.some((re) => re.test(text))) fail(f, 'contains what looks like a secret');
  if (!r.startsWith('tests/')) {
    for (const addr of text.match(EMAIL) ?? []) {
      const a = addr.toLowerCase();
      if (!a.endsWith('@contoso.com') && !/\.(example|invalid)$/.test(a)) fail(f, `email address outside contoso.com: ${addr}`);
    }
  }
  if (extname(f) === '.md') {
    for (const block of text.matchAll(/```mermaid\r?\n([\s\S]*?)```/g)) {
      if (!/^\s*sequenceDiagram/.test(block[1])) continue;
      for (const line of block[1].split(/\r?\n/)) {
        if (/-[->)x]+\+?-?\s*[^:]+:.*;/.test(line) || /^\s*Note\b.*;/.test(line)) fail(f, `semicolon in a sequenceDiagram message: ${line.trim()}`);
      }
    }
  }
}

// Docs carry a review date.
for (const f of files.filter((p) => rel(p).startsWith('docs/') && extname(p) === '.md')) {
  if (!/Last reviewed: [A-Z][a-z]+ \d{4}/.test(read(f))) fail(f, 'missing "Last reviewed: <Month> <Year>"');
}

if (errors.length) {
  console.error(errors.map((e) => `FAIL ${e}`).join('\n'));
  console.error(`\n${errors.length} problem(s).`);
  process.exit(1);
}
console.log(`ok   ${files.length} files checked: JSON, app package consistency, placeholders, secrets, em dashes, addresses, docs, mermaid.`);
