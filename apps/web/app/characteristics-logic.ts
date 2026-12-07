import type { Aptitudes } from './builder-data.ts';

/**
 * Wakfu's characteristic points (wakfu.wiki.gg/wiki/Characteristic, edited 2026-10-03, update 1.91):
 * level 2 gives an Intelligence point, then levels cycle Strength, Agility, Fortune, Intelligence,
 * except the Major levels. Values are per point; `cap` is the most points one line takes.
 */
export type Branch = 'int' | 'str' | 'agi' | 'luck' | 'major';
export type CharacteristicLine = {
  id: string;
  branch: Branch;
  label: string;
  /** wakassets/characteristics/<icon>.png */
  icon: string;
  /** Sheet keys and what one point adds to each. */
  gives: Record<string, number>;
  /** Text of one point, as the game shows it. */
  per: string;
  cap?: number;
};

export const branches: Branch[] = ['int', 'str', 'agi', 'luck', 'major'];
export const branchNames: Record<Branch, string> = {
  int: 'Inteligencia', str: 'Fuerza', agi: 'Agilidad', luck: 'Suerte', major: 'Mayor',
};
export const majorLevels = [25, 75, 125, 175, 225];

export const characteristicLines: CharacteristicLine[] = [
  { id: 'int_hp', branch: 'int', label: '% de PdV', icon: 'HP', gives: { hp_percent: 4 }, per: '+4 % PdV' },
  { id: 'int_res', branch: 'int', label: 'Resistencia elemental', icon: 'RES_IN_PERCENT', gives: { res_elemental: 10 }, per: '+10', cap: 10 },
  { id: 'int_barrier', branch: 'int', label: 'Barrera', icon: 'BARRIER', gives: { barrier: 1 }, per: '+1 activación', cap: 10 },
  { id: 'int_heal_received', branch: 'int', label: '% de curas recibidas', icon: 'HEAL_IN_PERCENT', gives: { heals_received: 6 }, per: '+6 %', cap: 5 },
  { id: 'int_armor', branch: 'int', label: '% de PdV en armadura', icon: 'ARMOR_PERCENT', gives: { armor_hp_percent: 4 }, per: '+4 %', cap: 10 },
  { id: 'str_mastery', branch: 'str', label: 'Dominio elemental', icon: 'DMG_IN_PERCENT', gives: { mastery_elemental: 5 }, per: '+5' },
  { id: 'str_melee', branch: 'str', label: 'Dominio de melé', icon: 'MELEE_DMG', gives: { mastery_melee: 8 }, per: '+8', cap: 20 },
  { id: 'str_distance', branch: 'str', label: 'Dominio distancia', icon: 'RANGED_DMG', gives: { mastery_distance: 8 }, per: '+8', cap: 20 },
  { id: 'str_hp', branch: 'str', label: 'PdV', icon: 'HP', gives: { hp: 20 }, per: '+20' },
  { id: 'agi_tackle', branch: 'agi', label: 'Placaje', icon: 'TACKLE', gives: { tackle: 6 }, per: '+6' },
  { id: 'agi_dodge', branch: 'agi', label: 'Esquiva', icon: 'DODGE', gives: { dodge: 6 }, per: '+6' },
  { id: 'agi_init', branch: 'agi', label: 'Iniciativa', icon: 'INIT', gives: { initiative: 4 }, per: '+4', cap: 20 },
  { id: 'agi_both', branch: 'agi', label: 'Placaje y esquiva', icon: 'DODGE', gives: { tackle: 4, dodge: 4 }, per: '+4 y +4' },
  { id: 'agi_will', branch: 'agi', label: 'Voluntad', icon: 'WILLPOWER', gives: { willpower: 1 }, per: '+1', cap: 20 },
  { id: 'luck_crit', branch: 'luck', label: '% de golpe crítico', icon: 'FEROCITY', gives: { critical: 1 }, per: '+1 %', cap: 20 },
  { id: 'luck_block', branch: 'luck', label: '% de anticipación', icon: 'BLOCK', gives: { block: 1 }, per: '+1 %', cap: 20 },
  { id: 'luck_crit_mastery', branch: 'luck', label: 'Dominio crítico', icon: 'CRITICAL_BONUS', gives: { mastery_critical: 4 }, per: '+4' },
  { id: 'luck_rear', branch: 'luck', label: 'Dominio espalda', icon: 'BACKSTAB_BONUS', gives: { mastery_rear: 6 }, per: '+6' },
  { id: 'luck_berserk', branch: 'luck', label: 'Dominio berserker', icon: 'BERSERK_DMG', gives: { mastery_berserk: 8 }, per: '+8' },
  { id: 'luck_heal', branch: 'luck', label: 'Dominio cura', icon: 'HEAL_IN_PERCENT', gives: { mastery_heal: 6 }, per: '+6' },
  { id: 'luck_rear_res', branch: 'luck', label: 'Resistencia espalda', icon: 'RES_BACKSTAB', gives: { res_rear: 4 }, per: '+4', cap: 20 },
  { id: 'luck_crit_res', branch: 'luck', label: 'Resistencia crítica', icon: 'CRITICAL_RES', gives: { res_critical: 4 }, per: '+4', cap: 20 },
  { id: 'major_ap', branch: 'major', label: 'PA', icon: 'AP', gives: { ap: 1 }, per: '+1 PA', cap: 1 },
  { id: 'major_mp', branch: 'major', label: 'PM y dominio', icon: 'MP', gives: { mp: 1, mastery_elemental: 20 }, per: '+1 PM, +20 dominio', cap: 1 },
  { id: 'major_range', branch: 'major', label: 'Alcance y dominio', icon: 'RANGE', gives: { range: 1, mastery_elemental: 40 }, per: '+1 alcance, +40 dominio', cap: 1 },
  { id: 'major_wp', branch: 'major', label: 'PW', icon: 'WP', gives: { wp: 2 }, per: '+2 PW', cap: 1 },
  { id: 'major_armor', branch: 'major', label: '% de armadura dada', icon: 'ARMOR_GIVEN', gives: { armor_given: 20 }, per: '+20 %', cap: 1 },
  { id: 'major_damage', branch: 'major', label: '% de daños infligidos', icon: 'FINAL_DMG_IN_PERCENT', gives: { damage_final: 10 }, per: '+10 %', cap: 1 },
  { id: 'major_res', branch: 'major', label: 'Resistencia elemental', icon: 'RES_IN_PERCENT', gives: { res_elemental: 50 }, per: '+50', cap: 1 },
  { id: 'major_heal', branch: 'major', label: '% de curas realizadas', icon: 'FINAL_HEAL_IN_PERCENT', gives: { heals_final: 10 }, per: '+10 %', cap: 1 },
  { id: 'major_indirect', branch: 'major', label: '% de daño indirecto', icon: 'INDIRECT_DMG', gives: { damage_indirect: 10, mastery_elemental: 40 }, per: '+10 %, +40 dominio', cap: 1 },
];

const cycle: Branch[] = ['int', 'str', 'agi', 'luck'];

/** Points each branch has at `level`. */
export function branchPoints(level: number): Record<Branch, number> {
  const points: Record<Branch, number> = { int: 0, str: 0, agi: 0, luck: 0, major: 0 };
  for (let lv = 2; lv <= level; lv++) {
    if (majorLevels.includes(lv)) points.major++;
    else points[cycle[(lv - 2) % 4]]++;
  }
  return points;
}

export type Points = Record<string, number>;

/** Keeps only known lines, within their cap and the points of each branch at `level`. */
export function clampPoints(points: Points, level: number): Points {
  const left = branchPoints(level);
  const out: Points = {};
  for (const line of characteristicLines) {
    const wanted = Math.max(0, Math.trunc(points[line.id] ?? 0));
    const given = Math.min(wanted, line.cap ?? Infinity, left[line.branch]);
    if (given > 0) {
      out[line.id] = given;
      left[line.branch] -= given;
    }
  }
  return out;
}

export function spentPoints(points: Points): Record<Branch, number> {
  const spent: Record<Branch, number> = { int: 0, str: 0, agi: 0, luck: 0, major: 0 };
  for (const line of characteristicLines) spent[line.branch] += points[line.id] ?? 0;
  return spent;
}

/** What the invested points add to the sheet, keyed like a piece's characteristics. */
export function characteristicBonus(points: Points): Record<string, number> {
  const bonus: Record<string, number> = {};
  for (const line of characteristicLines) {
    const n = points[line.id] ?? 0;
    if (!n) continue;
    for (const [key, value] of Object.entries(line.gives)) bonus[key] = (bonus[key] ?? 0) + value * n;
  }
  return bonus;
}

/** The four numbers the older parts of the app (and the market optimizer) still read. */
export function aptitudesFromPoints(points: Points): Aptitudes {
  const bonus = characteristicBonus(points);
  return { ap: bonus.ap ?? 0, mp: bonus.mp ?? 0, critical: bonus.critical ?? 0, resistance: bonus.res_elemental ?? 0 };
}

export function totalPointsSummary(points: Points, level: number): { spent: number; total: number } {
  const clamped = clampPoints(points, level);
  const avail = branchPoints(level);
  const spent = spentPoints(clamped);
  return {
    spent: branches.reduce((sum, b) => sum + spent[b], 0),
    total: branches.reduce((sum, b) => sum + avail[b], 0),
  };
}

export function stepPoint(points: Points, level: number, lineId: string, delta: number): Points {
  const line = characteristicLines.find(entry => entry.id === lineId);
  if (!line || !Number.isFinite(delta)) return clampPoints(points, level);
  const current = clampPoints(points, level);
  const available = branchPoints(level)[line.branch] - spentPoints(current)[line.branch];
  const now = current[lineId] ?? 0;
  const next = Math.max(0, Math.min(now + Math.trunc(delta), now + available, line.cap ?? Infinity));
  const out = { ...current };
  if (next > 0) out[lineId] = next;
  else delete out[lineId];
  return out;
}

export function clearBranchPoints(points: Points, branch?: Branch): Points {
  if (!branch) return {};
  const keep = new Set(characteristicLines.filter(line => line.branch !== branch).map(line => line.id));
  return Object.fromEntries(Object.entries(points).filter(([id, n]) => keep.has(id) && n > 0));
}

export function samePoints(left: Points | undefined, right: Points | undefined): boolean {
  const clean = (src: Points | undefined) => Object.entries(src ?? {}).filter(([, n]) => n > 0).sort(([a], [b]) => a.localeCompare(b));
  const a = clean(left);
  const b = clean(right);
  return a.length === b.length && a.every(([id, n], index) => b[index][0] === id && b[index][1] === n);
}

/** Standard Wakfu characteristic spread for a class role at `level`. */
export function typicalPoints(
  level: number,
  options?: { role?: 'damage' | 'healing' | 'defensive' | 'support'; reach?: 'melee' | 'distance'; extras?: string[] },
): Points {
  const role = options?.role ?? 'damage';
  const reach = options?.reach ?? 'melee';
  const extras = options?.extras ?? [];
  const avail = branchPoints(level);
  const out: Points = {};
  const put = (id: string, amount: number) => {
    if (amount > 0) out[id] = amount;
  };

  // Inteligencia: Resistencia elemental first, then Barrera for tanks, rest in % de PdV.
  const intRes = Math.min(10, avail.int);
  const intBarrier = role === 'defensive' ? Math.min(4, avail.int - intRes) : 0;
  put('int_res', intRes);
  put('int_barrier', intBarrier);
  put('int_hp', avail.int - intRes - intBarrier);

  // Fuerza: flat PdV for tanks; Melé or Distancia up to cap + Dominio elemental for others.
  if (role === 'defensive') {
    put('str_hp', avail.str);
  } else {
    const spec = Math.min(20, avail.str);
    put(reach === 'distance' ? 'str_distance' : 'str_melee', spec);
    put('str_mastery', avail.str - spec);
  }

  // Agilidad: Placaje for tanks, Voluntad + Esquiva for support, Esquiva for distance, Placaje y esquiva for melee.
  if (role === 'defensive') {
    put('agi_tackle', avail.agi);
  } else if (role === 'support') {
    const will = Math.min(20, avail.agi);
    put('agi_will', will);
    put('agi_dodge', avail.agi - will);
  } else {
    put(reach === 'distance' ? 'agi_dodge' : 'agi_both', avail.agi);
  }

  // Suerte: Anticipación + Resistencias for tanks; Golpe crítico + specialized mastery for damage/heal.
  if (role === 'defensive') {
    const block = Math.min(20, avail.luck);
    const critRes = Math.min(20, avail.luck - block);
    const rearRes = Math.min(20, avail.luck - block - critRes);
    put('luck_block', block);
    put('luck_crit_res', critRes);
    put('luck_rear_res', rearRes);
    put('luck_heal', avail.luck - block - critRes - rearRes);
  } else if (role === 'healing') {
    const crit = Math.min(20, avail.luck);
    put('luck_crit', crit);
    put('luck_heal', avail.luck - crit);
  } else if (role === 'support') {
    const block = Math.min(20, avail.luck);
    const crit = Math.min(20, avail.luck - block);
    put('luck_block', block);
    put('luck_crit', crit);
    put('luck_heal', avail.luck - block - crit);
  } else {
    const crit = Math.min(20, avail.luck);
    put('luck_crit', crit);
    const secondary = extras.includes('mastery_berserk') && !extras.includes('mastery_critical')
      ? 'luck_berserk'
      : extras.includes('mastery_rear') && !extras.includes('mastery_critical')
        ? 'luck_rear'
        : 'luck_crit_mastery';
    put(secondary, avail.luck - crit);
  }

  // Mayor: 1 point per line up to avail.major.
  const majorOrder = role === 'defensive'
    ? ['major_ap', 'major_mp', 'major_res', 'major_armor', 'major_wp']
    : role === 'healing'
      ? (reach === 'distance'
        ? ['major_ap', 'major_mp', 'major_range', 'major_heal', 'major_res']
        : ['major_ap', 'major_mp', 'major_heal', 'major_res', 'major_range'])
      : role === 'support'
        ? ['major_ap', 'major_mp', 'major_range', 'major_res', 'major_armor']
        : (reach === 'distance'
          ? ['major_ap', 'major_mp', 'major_range', 'major_damage', 'major_res']
          : ['major_ap', 'major_mp', 'major_damage', 'major_res', 'major_wp']);
  for (const id of majorOrder.slice(0, avail.major)) put(id, 1);

  return clampPoints(out, level);
}
