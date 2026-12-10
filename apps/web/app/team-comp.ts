/**
 * Team suggestion for a build card: what a 4-character team still needs once this build
 * covers its own roles, and the classes that usually fill those gaps. Rule-based on purpose:
 * it is a hint for the player, not a meta ranking.
 */
import type { DungeonEntry, PlayRole } from './builder-data.ts';

/** Classes that play each role well (Wakfu breed ids), most common first. */
const classesForRole: Record<'tank' | 'heal' | 'support' | 'placement' | 'damage', number[]> = {
  tank: [11, 1, 12],          // Sacrógrito, Feca, Pandawa
  heal: [7, 2, 10],           // Aniripsa, Osamodas, Sadida
  support: [5, 16, 14],       // Xelor, Steamer, Zobal
  placement: [19, 18, 5],     // Hipermago, Selotrop, Xelor
  damage: [8, 9, 4],          // Yopuka, Ocra, Sram
};

const roleNames: Record<keyof typeof classesForRole, string> = {
  tank: 'Tanque', heal: 'Curación', support: 'Apoyo', placement: 'Posicionamiento', damage: 'Daño',
};

/** `usual`: a class you often play with that already fills this role (from the Diario). */
export type TeamNeed = { role: string; classes: number[]; usual?: number };

export function teamNeeds(roles: readonly PlayRole[] = [], job?: number, usual: readonly number[] = []): TeamNeed[] {
  const has = (role: PlayRole) => roles.includes(role);
  const covered = {
    tank: has('tank'),
    heal: has('heal'),
    support: has('support'),
    placement: has('placement'),
    damage: has('dmg_melee') || has('dmg_distance'),
  };
  // A team of 4 wants damage, a tank and a healer first; support or placement round it off.
  const order: (keyof typeof classesForRole)[] = ['tank', 'heal', 'damage', 'support', 'placement'];
  return order.filter(role => !covered[role]).slice(0, 3)
    .map(role => {
      const fits = classesForRole[role].filter(id => id !== job);
      const mate = usual.find(id => id !== job && fits.includes(id));
      return { role: roleNames[role], classes: fits.slice(0, 2), ...(mate !== undefined ? { usual: mate } : {}) };
    });
}

/**
 * Classes of the allies you fight with most, from the Diario (one count per fight, at least
 * two fights). The class comes from the ally's class icon address (`…logo-<class>.png`).
 */
export function usualClasses(journal: readonly DungeonEntry[], breedOfKey: (key: string) => number | undefined): number[] {
  const count = new Map<number, number>();
  for (const entry of journal) {
    const seen = new Set<number>();
    for (const ally of entry.allies ?? []) {
      const key = /(?:logo-)?([a-z]+)\.png(?:\?.*)?$/.exec(ally.classIcon ?? '')?.[1];
      const breed = key ? breedOfKey(key) : undefined;
      if (breed !== undefined) seen.add(breed);
    }
    for (const breed of seen) count.set(breed, (count.get(breed) ?? 0) + 1);
  }
  return [...count].filter(([, fights]) => fights >= 2).sort((a, b) => b[1] - a[1]).map(([breed]) => breed);
}

export const TEAM_MAX = 6;
export type TeamRole = { role: string; by: string[]; classes: number[] };

/**
 * A group of up to 6 builds: who covers each role (tank, healing, damage, support, placement) and
 * the classes that would fill the empty ones, skipping classes already in the group.
 */
export function teamCoverage(members: readonly { title: string; roles?: readonly PlayRole[]; job?: number }[]): { roles: TeamRole[]; missing: TeamRole[] } {
  const group = members.slice(0, TEAM_MAX);
  const inGroup = new Set(group.map(member => member.job).filter((job): job is number => job !== undefined));
  const covers = (role: keyof typeof classesForRole, roles: readonly PlayRole[]) =>
    role === 'damage' ? roles.includes('dmg_melee') || roles.includes('dmg_distance') : roles.includes(role);
  const order: (keyof typeof classesForRole)[] = ['tank', 'heal', 'damage', 'support', 'placement'];
  const roles = order.map(role => ({
    role: roleNames[role],
    by: group.filter(member => covers(role, member.roles ?? [])).map(member => member.title),
    classes: classesForRole[role].filter(id => !inGroup.has(id)).slice(0, 2),
  }));
  return { roles, missing: roles.filter(role => !role.by.length) };
}
