/**
 * Outbound allow-list. Every email, Teams chat message and channel post passes here first.
 *
 * Default: only @contoso.com addresses and the programme's own Teams channels. Exact domain match,
 * so "contoso.com.example", "mail.contoso.com" and "notcontoso.com" are all blocked. If any
 * recipient is blocked, the whole message is held for a person to fix: a partial send of a winner
 * announcement is worse than a late one.
 */

import { DEFAULT_POLICY } from './policy.js';

const LOCAL = /^[a-z0-9._%+-]{1,64}$/;
const DOMAIN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** @returns {{ ok: boolean, reason?: string, normalised?: string }} */
export function checkAddress(address, policy = DEFAULT_POLICY.outbound) {
  const a = String(address ?? '').trim().toLowerCase();
  if (!a) return { ok: false, reason: 'empty' };
  if (/[\s<>"',;]/.test(a)) return { ok: false, reason: 'invalid-address' };
  const parts = a.split('@');
  if (parts.length !== 2) return { ok: false, reason: 'invalid-address' };
  const [local, domain] = parts;
  if (!LOCAL.test(local) || !DOMAIN.test(domain)) return { ok: false, reason: 'invalid-address' };
  if (!policy.allowedDomains.map((d) => d.toLowerCase()).includes(domain)) return { ok: false, reason: 'domain-not-allowed' };
  return { ok: true, normalised: a };
}

/**
 * @param {Array<string | { type: 'email' | 'teamsUser' | 'teamsChannel', address?: string, upn?: string, channel?: string }>} recipients
 * @returns {{ ok: boolean, allowed: object[], blocked: Array<{ recipient: string, reason: string }> }}
 */
export function checkRecipients(recipients, policy = DEFAULT_POLICY.outbound) {
  const allowed = [];
  const blocked = [];
  const list = Array.isArray(recipients) ? recipients : [];
  if (list.length === 0) return { ok: false, allowed, blocked: [{ recipient: '', reason: 'no-recipients' }] };
  if (list.length > policy.maxRecipients) {
    return { ok: false, allowed, blocked: [{ recipient: `${list.length} recipients`, reason: 'too-many-recipients' }] };
  }
  const seen = new Set();
  for (const r of list) {
    const item = typeof r === 'string' ? { type: 'email', address: r } : r ?? {};
    if (item.type === 'teamsChannel') {
      const ch = String(item.channel ?? '').trim().toLowerCase();
      if (policy.allowedChannels.includes(ch)) {
        if (!seen.has(`ch:${ch}`)) allowed.push({ type: 'teamsChannel', channel: ch });
        seen.add(`ch:${ch}`);
      } else blocked.push({ recipient: ch || '(empty channel)', reason: 'channel-not-allowed' });
      continue;
    }
    if (item.type !== 'email' && item.type !== 'teamsUser') {
      blocked.push({ recipient: String(item.type ?? 'unknown'), reason: 'unknown-recipient-type' });
      continue;
    }
    const raw = item.type === 'email' ? item.address : item.upn;
    const c = checkAddress(raw, policy);
    if (!c.ok) {
      blocked.push({ recipient: String(raw ?? ''), reason: c.reason });
      continue;
    }
    const key = `${item.type}:${c.normalised}`;
    if (!seen.has(key)) allowed.push(item.type === 'email' ? { type: 'email', address: c.normalised } : { type: 'teamsUser', upn: c.normalised });
    seen.add(key);
  }
  return { ok: blocked.length === 0, allowed, blocked };
}
