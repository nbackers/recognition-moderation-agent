/**
 * A read-only view of the employee directory (an HR system export, synced on a schedule).
 *
 * Identities are compared case-insensitively after trimming. Use a stable identifier (the UPN or
 * the Entra object id). A name match is never treated as identity: the Recognition Assistant asks
 * the nominator to choose when a name matches more than one person.
 */

export const normaliseId = (v) => String(v ?? '').trim().toLowerCase();

/**
 * @param {Array<{ id: string, upn: string, displayName: string, team: string, site: string,
 *   shift: string, roleLevel: string, managerId?: string | null, active: boolean }>} employees
 */
export function createDirectory(employees) {
  const byId = new Map();
  const byUpn = new Map();
  for (const e of employees ?? []) {
    const rec = Object.freeze({ ...e });
    byId.set(normaliseId(e.id), rec);
    byUpn.set(normaliseId(e.upn), rec);
  }

  const get = (key) => byUpn.get(normaliseId(key)) ?? byId.get(normaliseId(key)) ?? null;

  return Object.freeze({
    get,
    all: () => [...byId.values()],
    managerOf(key) {
      const e = get(key);
      return e?.managerId ? get(e.managerId) : null;
    },
    /** True if `managerKey` is anywhere above `employeeKey` in the reporting line. */
    isInManagementChain(managerKey, employeeKey) {
      const target = get(managerKey);
      let current = get(employeeKey);
      for (let depth = 0; current && target && depth < 10; depth += 1) {
        const m = current.managerId ? get(current.managerId) : null;
        if (!m) return false;
        if (m.id === target.id) return true;
        current = m;
      }
      return false;
    },
    /**
     * People lookup for nominee disambiguation. Returns active employees only, with the minimum
     * needed to pick the right person: no shift, role level, manager or employment details.
     */
    searchPeople(query, { limit = 5 } = {}) {
      const q = String(query ?? '').trim().toLowerCase();
      if (q.length < 2) return [];
      return [...byId.values()]
        .filter((e) => {
          const name = e.displayName.toLowerCase();
          return e.active && (name.startsWith(q) || name.split(/\s+/).some((part) => part.startsWith(q)));
        })
        .slice(0, limit)
        .map(({ upn, displayName, team, site }) => ({ upn, displayName, team, site }));
    },
  });
}
