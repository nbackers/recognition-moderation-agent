/**
 * Fairness report for the moderation panel.
 *
 * Compares nominations, approvals and winners by team, site, shift and role level against
 * headcount, and flags groups that are under-represented. It describes the programme's reach,
 * not individuals: the output has no person-level rows, groups smaller than the minimum are
 * suppressed, and sensitive attributes (gender, age, ethnicity, health and similar) are refused
 * as dimensions and refused if they appear in the input. Nothing is inferred about anyone.
 *
 * A flag is a prompt for the panel to look and ask why, for example to promote the programme to
 * a night shift. It never changes a decision or adds a winner.
 */

import { DEFAULT_POLICY, FAIRNESS_DIMENSIONS, SENSITIVE_ATTRIBUTES } from './policy.js';

const COUNTED = new Set(['awaiting_moderation', 'awaiting_second_moderator', 'panel_split', 'approved', 'returned_to_nominator', 'declined']);
const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;

export class FairnessInputError extends Error {}

/**
 * @param {{ nominations: Array<{ team: string, site: string, shift: string, roleLevel: string,
 *   status: string, winner?: boolean }>, headcount: Record<string, Record<string, number>>,
 *   dimensions?: string[], policy?: object }} input
 */
export function fairnessReport({ nominations, headcount, dimensions = FAIRNESS_DIMENSIONS, policy = DEFAULT_POLICY }) {
  const cfg = policy.fairness;
  for (const d of dimensions) {
    if (!FAIRNESS_DIMENSIONS.includes(d)) throw new FairnessInputError(`Dimension "${d}" is not allowed in the fairness report.`);
  }
  const sensitive = new Set(SENSITIVE_ATTRIBUTES.map((s) => s.toLowerCase()));
  for (const n of nominations) {
    const bad = Object.keys(n).find((k) => sensitive.has(k.toLowerCase()));
    if (bad) throw new FairnessInputError(`Input contains a sensitive attribute ("${bad}"). Remove it at source; it is never used.`);
  }
  for (const k of Object.keys(headcount)) {
    if (sensitive.has(k.toLowerCase())) throw new FairnessInputError(`Headcount contains a sensitive attribute ("${k}").`);
  }

  const counted = nominations.filter((n) => COUNTED.has(n.status));
  const totals = {
    nominations: counted.length,
    approved: counted.filter((n) => n.status === 'approved').length,
    winners: counted.filter((n) => n.winner).length,
  };

  const report = { totals, dimensions: {}, flags: [], dataQuality: [], suppressedGroups: 0, generatedFrom: 'aggregates only' };

  for (const dim of dimensions) {
    const heads = headcount[dim] ?? {};
    const totalHeads = Object.values(heads).reduce((a, b) => a + b, 0);
    if (!totalHeads) {
      report.dataQuality.push({ dimension: dim, message: 'No headcount for this dimension; not reported.' });
      continue;
    }
    const groups = [];
    const known = new Set(Object.keys(heads));
    const unknown = [...new Set(counted.map((n) => n[dim]).filter((g) => !known.has(g)))];
    if (unknown.length) {
      report.dataQuality.push({ dimension: dim, message: `${unknown.length} group value(s) in nominations are missing from headcount.` });
    }
    const avgPer100 = (totals.nominations / totalHeads) * 100;

    for (const [group, hc] of Object.entries(heads)) {
      if (hc < cfg.minGroupSize) {
        report.suppressedGroups += 1;
        groups.push({ group, suppressed: true });
        continue;
      }
      const inGroup = counted.filter((n) => n[dim] === group);
      const noms = inGroup.length;
      const approved = inGroup.filter((n) => n.status === 'approved').length;
      const winners = inGroup.filter((n) => n.winner).length;
      const headShare = hc / totalHeads;
      const nomShare = totals.nominations ? noms / totals.nominations : 0;
      const ratio = headShare ? nomShare / headShare : 0;
      const g = {
        group,
        suppressed: false,
        headcount: hc,
        nominations: noms,
        approved,
        winners,
        nominationsPer100: round1((noms / hc) * 100),
        averagePer100: round1(avgPer100),
        representation: round2(ratio),
        flags: [],
      };
      if (totals.nominations > 0 && noms === 0) g.flags.push('never-nominated');
      else if (totals.nominations > 0 && ratio < cfg.underRepresentedRatio) g.flags.push('under-represented');
      if (totals.winners >= cfg.winnersCheckMinTotal && headShare >= cfg.winnersCheckMinShare && winners === 0) g.flags.push('no-winners');
      for (const f of g.flags) {
        report.flags.push({
          dimension: dim,
          group,
          flag: f,
          message:
            f === 'never-nominated'
              ? `${group}: ${hc} people, no nominations this round.`
              : f === 'under-represented'
                ? `${group}: ${g.nominationsPer100} nominations per 100 people against an average of ${g.averagePer100}.`
                : `${group}: ${round1(headShare * 100)}% of headcount, no winners this round.`,
        });
      }
      groups.push(g);
    }
    report.dimensions[dim] = groups;
  }
  return report;
}

/**
 * Expand group counts (as exported from the reporting model) into rows the report can count.
 * Winners are a subset of approved. Rows carry group attributes only, never a person.
 */
export function expandGroups(groups) {
  const rows = [];
  for (const g of groups) {
    const base = { team: g.team, site: g.site, shift: g.shift, roleLevel: g.roleLevel, category: g.category };
    const winners = g.winners ?? 0;
    if (winners > (g.approved ?? 0)) throw new FairnessInputError(`More winners than approvals in ${g.team} / ${g.category}.`);
    for (let i = 0; i < (g.approved ?? 0); i += 1) rows.push({ ...base, status: 'approved', winner: i < winners });
    for (let i = 0; i < (g.returned ?? 0); i += 1) rows.push({ ...base, status: 'returned_to_nominator', winner: false });
    for (let i = 0; i < (g.declined ?? 0); i += 1) rows.push({ ...base, status: 'declined', winner: false });
    for (let i = 0; i < (g.awaiting ?? 0); i += 1) rows.push({ ...base, status: 'awaiting_moderation', winner: false });
    for (let i = 0; i < (g.notAccepted ?? 0); i += 1) rows.push({ ...base, status: 'not_accepted', winner: false });
  }
  return rows;
}

/**
 * Counts by category and team, for "summarise this round's nominations by value and team".
 * With `headcount`, teams smaller than the minimum group size are listed in `suppressedTeams` and
 * left out of `byCategoryTeam`, as in the fairness report.
 */
export function roundSummary(nominations, { headcount, policy = DEFAULT_POLICY } = {}) {
  const counted = nominations.filter((n) => COUNTED.has(n.status));
  const teams = headcount?.team ?? null;
  const suppressedTeams = teams ? Object.keys(teams).filter((t) => teams[t] < policy.fairness.minGroupSize) : [];
  const hidden = new Set(suppressedTeams);
  const byCategory = {};
  const byCategoryTeam = {};
  for (const n of counted) {
    byCategory[n.category] = (byCategory[n.category] ?? 0) + 1;
    if (hidden.has(n.team)) continue;
    byCategoryTeam[n.category] ??= {};
    byCategoryTeam[n.category][n.team] = (byCategoryTeam[n.category][n.team] ?? 0) + 1;
  }
  return { total: counted.length, byCategory, byCategoryTeam, suppressedTeams };
}
