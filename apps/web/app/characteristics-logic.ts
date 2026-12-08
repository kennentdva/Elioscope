import type { Aptitudes } from './builder-data.ts';

/**
 * Labels are the game's own (content.146.* in i18n_es.jar).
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
  { id: 'int_hp', branch: 'int', label: '% de puntos de vida', icon: 'HP', gives: { hp_percent: 4 }, per: '+4 % PdV' },
  { id: 'int_res', branch: 'int', label: 'Resistencia elemental', icon: 'RES_IN_PERCENT', gives: { res_elemental: 10 }, per: '+10', cap: 10 },
  { id: 'int_barrier', branch: 'int', label: 'Parapeto', icon: 'BARRIER', gives: { barrier: 1 }, per: '+1 activación', cap: 10 },
  { id: 'int_heal_received', branch: 'int', label: '% de curas recibidas', icon: 'HEAL_IN_PERCENT', gives: { heals_received: 6 }, per: '+6 %', cap: 5 },
  { id: 'int_armor', branch: 'int', label: '% de puntos de vida en armadura', icon: 'ARMOR_PERCENT', gives: { armor_hp_percent: 4 }, per: '+4 %', cap: 10 },
  { id: 'str_mastery', branch: 'str', label: 'Dominio elemental', icon: 'DMG_IN_PERCENT', gives: { mastery_elemental: 5 }, per: '+5' },
  { id: 'str_melee', branch: 'str', label: 'Dominio de melé', icon: 'MELEE_DMG', gives: { mastery_melee: 8 }, per: '+8', cap: 20 },
  { id: 'str_distance', branch: 'str', label: 'Dominio distancia', icon: 'RANGED_DMG', gives: { mastery_distance: 8 }, per: '+8', cap: 20 },
  { id: 'str_hp', branch: 'str', label: 'Puntos de vida', icon: 'HP', gives: { hp: 20 }, per: '+20' },
  { id: 'agi_tackle', branch: 'agi', label: 'Placaje', icon: 'TACKLE', gives: { tackle: 6 }, per: '+6' },
  { id: 'agi_dodge', branch: 'agi', label: 'Esquiva', icon: 'DODGE', gives: { dodge: 6 }, per: '+6' },
  { id: 'agi_init', branch: 'agi', label: 'Iniciativa', icon: 'INIT', gives: { initiative: 4 }, per: '+4', cap: 20 },
  { id: 'agi_both', branch: 'agi', label: 'Placaje y esquiva', icon: 'DODGE', gives: { tackle: 4, dodge: 4 }, per: '+4 y +4' },
  { id: 'agi_will', branch: 'agi', label: 'Voluntad', icon: 'WILLPOWER', gives: { willpower: 1 }, per: '+1', cap: 20 },
  { id: 'luck_crit', branch: 'luck', label: '% de golpe crítico', icon: 'FEROCITY', gives: { critical: 1 }, per: '+1 %', cap: 20 },
  { id: 'luck_block', branch: 'luck', label: '% de anticipación', icon: 'BLOCK', gives: { block: 1 }, per: '+1 %', cap: 20 },
  { id: 'luck_crit_mastery', branch: 'luck', label: 'Dominio crítico', icon: 'CRITICAL_BONUS', gives: { mastery_critical: 4 }, per: '+4' },
  { id: 'luck_rear', branch: 'luck', label: 'Dominio espalda', icon: 'BACKSTAB_BONUS', gives: { mastery_rear: 6 }, per: '+6' },
  { id: 'luck_berserk', branch: 'luck', label: 'Dominio berserker (PdV < 50%)', icon: 'BERSERK_DMG', gives: { mastery_berserk: 8 }, per: '+8' },
  { id: 'luck_heal', branch: 'luck', label: 'Dominio cura', icon: 'HEAL_IN_PERCENT', gives: { mastery_heal: 6 }, per: '+6' },
  { id: 'luck_rear_res', branch: 'luck', label: 'Resistencia por la espalda', icon: 'RES_BACKSTAB', gives: { res_rear: 4 }, per: '+4', cap: 20 },
  { id: 'luck_crit_res', branch: 'luck', label: 'Resistencia crítica', icon: 'CRITICAL_RES', gives: { res_critical: 4 }, per: '+4', cap: 20 },
  { id: 'major_ap', branch: 'major', label: 'Puntos de acción', icon: 'AP', gives: { ap: 1 }, per: '+1 PA', cap: 1 },
  { id: 'major_mp', branch: 'major', label: 'Puntos de movimiento y daños', icon: 'MP', gives: { mp: 1, mastery_elemental: 20 }, per: '+1 PM, +20 dominio', cap: 1 },
  { id: 'major_range', branch: 'major', label: 'Alcance y daños', icon: 'RANGE', gives: { range: 1, mastery_elemental: 40 }, per: '+1 alcance, +40 dominio', cap: 1 },
  { id: 'major_wp', branch: 'major', label: 'Punto de Wakfu', icon: 'WP', gives: { wp: 2 }, per: '+2 PW', cap: 1 },
  { id: 'major_armor', branch: 'major', label: '% de armadura dada', icon: 'ARMOR_GIVEN', gives: { armor_given: 20 }, per: '+20 %', cap: 1 },
  { id: 'major_damage', branch: 'major', label: '% de daños infligidos', icon: 'FINAL_DMG_IN_PERCENT', gives: { damage_final: 10 }, per: '+10 %', cap: 1 },
  { id: 'major_res', branch: 'major', label: 'Resistencia elemental', icon: 'RES_IN_PERCENT', gives: { res_elemental: 50 }, per: '+50', cap: 1 },
  { id: 'major_heal', branch: 'major', label: '% de curas realizadas', icon: 'FINAL_HEAL_IN_PERCENT', gives: { heals_final: 10 }, per: '+10 %', cap: 1 },
  { id: 'major_indirect', branch: 'major', label: '% de daños indirectos', icon: 'INDIRECT_DMG', gives: { damage_indirect: 10, mastery_elemental: 40 }, per: '+10 %, +40 dominio', cap: 1 },
];

/**
 * What each line does, shown on hover. Texts in quotes come from the game's `<STAT>Description`
 * entries in i18n_es.jar; Parapeto, % de curas recibidas, % de PdV en armadura and the combined
 * Major lines have no description there and are written from their per-point effect.
 */
const game = {
  hp: 'Los puntos de vida (PdV) representan el estado de salud del personaje.',
  res: 'Resistencia a los daños de todos los elementos.',
  mastery: 'Bonus de daños de todos los elementos.',
  melee: 'El dominio de melé se añade al dominio elemental para aumentar los daños infligidos a los objetivos que se encuentren a 2 casillas o menos del atacante.',
  distance: 'El dominio distancia se añade al dominio elemental para aumentar los daños infligidos a los objetivos que se encuentren a 3 casillas o más del atacante.',
  tackle: 'El placaje aumenta tu capacidad de mantener a un adversario en el cuerpo a cuerpo. Se contrarresta con la esquiva de tu adversario.',
  dodge: 'La esquiva aumenta tu capacidad de alejarte de un adversario en cuerpo a cuerpo. Se contrarresta con el placaje de tu adversario.',
  init: 'Aumenta tu puntuación de iniciativa y la de tu equipo. Empieza a jugar el equipo con mayor iniciativa.',
  will: 'Aumenta tu capacidad de retirar PA y PM, además de tu resistencia a las pérdidas de PA y PM.',
  crit: 'Cada punto de golpe crítico aumenta un 1% la probabilidad de realizar un golpe crítico. Los golpes críticos aumentan los daños causados en un 25%.',
  block: 'Cada punto de anticipación aumenta un 1% tu probabilidad de reducir un 20% los daños recibidos.',
  critMastery: 'El dominio crítico se añade al dominio elemental para aumentar los daños causados por los golpes críticos.',
  rear: 'El dominio espalda se añade al dominio elemental para aumentar los daños causados por la espalda al objetivo.',
  berserk: 'El dominio berserker se añade al dominio elemental para aumentar los daños causados cuando tienes menos del 50% de tus PdV máx.',
  heal: 'El dominio cura se añade al dominio elemental para aumentar la eficacia de los hechizos de cura.',
  rearRes: 'La resistencia por la espalda disminuye los daños de los ataques sufridos por la espalda.',
  critRes: 'La resistencia crítica disminuye los daños de los ataques críticos sufridos.',
  ap: 'Los puntos de acción (PA) permiten lanzar hechizos y utilizar objetos o armas en combate.',
  mp: 'Los puntos de movimiento (PM) permiten desplazarse en combate.',
  range: 'El bonus al alcance aumenta una casilla el alcance de los hechizos a distancia.',
  wp: 'Los puntos de Wakfu (PW) permiten lanzar ciertos hechizos especiales.',
  armorGiven: 'Aumenta el porcentaje de la armadura que das a otros aliados además de solo a ti. La armadura está limitada al 50% de los PdV máx.',
  damage: 'Aumenta el porcentaje de todos los daños que infliges.',
  healDone: 'Aumenta el porcentaje de todas las curas que realizas.',
  indirect: 'Aumenta en porcentaje los daños que infliges mediante glifos, venenos, trampas... Todo lo que no está directamente infligido por un hechizo o un arma.',
};
export const characteristicHelp: Record<string, string> = {
  int_hp: `Aumenta tus PdV máximos en un porcentaje. ${game.hp}`,
  int_res: game.res,
  int_barrier: 'Reduce los daños recibidos con cada golpe que te alcanza. Cada punto añade una activación por combate.',
  int_heal_received: 'Aumenta el porcentaje de las curas que recibes.',
  int_armor: 'Te da armadura igual a este porcentaje de tus PdV máximos. La armadura absorbe daños antes que los PdV.',
  str_mastery: game.mastery,
  str_melee: game.melee,
  str_distance: game.distance,
  str_hp: game.hp,
  agi_tackle: game.tackle,
  agi_dodge: game.dodge,
  agi_init: game.init,
  agi_both: `${game.tackle} ${game.dodge}`,
  agi_will: game.will,
  luck_crit: game.crit,
  luck_block: game.block,
  luck_crit_mastery: game.critMastery,
  luck_rear: game.rear,
  luck_berserk: game.berserk,
  luck_heal: game.heal,
  luck_rear_res: game.rearRes,
  luck_crit_res: game.critRes,
  major_ap: game.ap,
  major_mp: `${game.mp} Además da +20 de dominio elemental.`,
  major_range: `${game.range} Además da +40 de dominio elemental.`,
  major_wp: game.wp,
  major_armor: game.armorGiven,
  major_damage: game.damage,
  major_res: game.res,
  major_heal: game.healDone,
  major_indirect: `${game.indirect} Además da +40 de dominio elemental.`,
};

const cycle: Branch[] = ['int', 'str', 'agi', 'luck'];

/**
 * Points each branch has at `level`. Every level from 2 gives a cycle point and the Major
 * levels give one more: the game window of a level 171 character shows 43/43/42/42 + 3.
 */
export function branchPoints(level: number): Record<Branch, number> {
  const points: Record<Branch, number> = { int: 0, str: 0, agi: 0, luck: 0, major: 0 };
  for (let lv = 2; lv <= level; lv++) {
    points[cycle[(lv - 2) % 4]]++;
    if (majorLevels.includes(lv)) points.major++;
  }
  return points;
}

/**
 * Ids of the game's «Código de características» (`<id>:<points>` joined by `-`). They are the
 * `content.146.<id>` names in i18n_es.jar. 1, 2, 3, 4, 9, 11, 16, 17, 19, 20, 23, 30 and 35 were
 * checked against two real codes and their windows; the rest come from the matching game name.
 */
export const gameCodeIds: Record<string, number> = {
  int_hp: 1, int_res: 16, int_barrier: 17, int_heal_received: 27, int_armor: 36,
  str_mastery: 23, str_melee: 26, str_distance: 30, str_hp: 31,
  agi_tackle: 18, agi_dodge: 19, agi_init: 20, agi_both: 21, agi_will: 37,
  luck_crit: 9, luck_block: 10, luck_crit_mastery: 11, luck_rear: 12, luck_berserk: 13, luck_heal: 14, luck_rear_res: 15, luck_crit_res: 34,
  major_ap: 2, major_mp: 3, major_range: 4, major_wp: 5, major_armor: 6, major_damage: 8, major_res: 35, major_heal: 38, major_indirect: 39,
};
const lineByGameId = new Map(Object.entries(gameCodeIds).map(([line, id]) => [id, line]));

/** The code Wakfu pastes into its characteristics window. Lines without points are left out, as the game does. */
export function encodeGameCode(points: Points): string {
  return Object.entries(points)
    .filter(([line, n]) => n > 0 && gameCodeIds[line] !== undefined)
    .map(([line, n]) => [gameCodeIds[line], Math.trunc(n)] as const)
    .sort((a, b) => a[0] - b[0])
    .map(([id, n]) => `${id}:${n}`)
    .join('-');
}

/** Reads a code copied from the game. Points are not clamped here: the caller checks them against a level. */
export function decodeGameCode(code: string): Points {
  const text = code.trim();
  if (!text) return {};
  if (!/^\d+:\d+(-\d+:\d+)*$/.test(text)) throw new Error('No es un código de características de Wakfu (ejemplo: 1:33-16:10-2:1).');
  const out: Points = {};
  for (const pair of text.split('-')) {
    const [id, n] = pair.split(':').map(Number);
    const line = lineByGameId.get(id);
    if (!line) throw new Error(`El código trae la característica ${id}, que Elioscope no conoce.`);
    if (out[line] !== undefined) throw new Error(`La característica ${id} está repetida en el código.`);
    if (n > 0) out[line] = n;
  }
  return out;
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

/**
 * Applies as much of a pasted code as `level` allows: each line keeps what its cap and branch
 * still have, in the game's line order. `dropped` lists the points that did not fit and `left`
 * the points still free to spend.
 */
export function fitGameCode(read: Points, level: number): { points: Points; dropped: { id: string; label: string; lost: number }[]; left: number } {
  const points = clampPoints(read, level);
  const dropped = characteristicLines
    .map(line => ({ id: line.id, label: line.label, lost: (read[line.id] ?? 0) - (points[line.id] ?? 0) }))
    .filter(line => line.lost > 0);
  const avail = branchPoints(level);
  const spent = spentPoints(points);
  const left = branches.reduce((sum, branch) => sum + avail[branch] - spent[branch], 0);
  return { points, dropped, left };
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

  // Inteligencia: Resistencia elemental first, then Parapeto for tanks, rest in % de PdV.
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
