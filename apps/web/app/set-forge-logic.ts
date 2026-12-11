// Turns the "build me a set" form into a SetForge request, and its answer into an in-game sheet.
import type { Aptitudes, Catalog, CatalogIndex, Characteristics, IndexItem, Movement } from './builder-data.ts';
import { characteristicBonus, clampPoints, samePoints, typicalPoints, type Points } from './characteristics-logic.ts';
import { classMechanic, classRolePlan } from './class-mechanics.ts';
import { isSocketableSlot } from './enchantments-logic.ts';

export const elementNames = ['Fuego', 'Agua', 'Tierra', 'Aire'] as const;
export type DamageExtra = 'mastery_rear' | 'mastery_critical' | 'mastery_berserk' | 'mastery_heal';
export const damageExtraNames: Record<DamageExtra, string> = {
  mastery_rear: 'Espalda', mastery_critical: 'Crítico', mastery_berserk: 'Berserker', mastery_heal: 'Cura',
};
export type Priority = 'mastery' | 'resistance' | 'hp' | 'critical' | 'range' | 'dodge' | 'tackle' | 'initiative' | 'wp' | 'owned' | 'price';
export const priorityNames: Record<Priority, string> = {
  mastery: 'Dominio', resistance: 'Resistencia', hp: 'Vida', critical: 'Crítico', range: 'Alcance',
  dodge: 'Esquiva', tackle: 'Placaje', initiative: 'Iniciativa', wp: 'PW',
  owned: 'Piezas que tengo', price: 'Precio bajo',
};
export type Role = 'damage' | 'healing' | 'defensive' | 'support';
export const roleNames: Record<Role, string> = { damage: 'Daño', healing: 'Cura', defensive: 'Tanque', support: 'Apoyo' };

/** What the player asks for. Targets are the in-game sheet (base + characteristics + gear); 0 means no minimum. */
export type ForgeForm = {
  classId?: number;
  elements: number[];
  reach: 'melee' | 'distance';
  extras: DamageExtra[];
  targets: { ap: number; mp: number; range: number; wp: number; critical: number; resistance: number };
  priorities: Priority[];
  allowNation: boolean;
  /** Levels below the character level still considered. */
  floor: number;
  /** Most kamas to spend on pieces with a known price; null = no limit. */
  budget: number | null;
  /** Highest Wakfu rarity considered (2 raro, 3 mítico, 4 legendario); null = all. */
  maxQuality: number | null;
  /** Only pieces the player has a copy of. */
  onlyOwned: boolean;
  /** What shards (engarces) and sublimations add, read from the game sheet; the engine doesn't pick them. */
  bonus: Bonus;
};
export type Bonus = { mastery: number; resistance: number; hp: number; critical: number };

export const defaultForm: ForgeForm = {
  elements: [0, 2],
  reach: 'melee',
  extras: [],
  targets: { ap: 11, mp: 4, range: 0, wp: 0, critical: 0, resistance: 0 },
  priorities: ['mastery', 'resistance', 'hp'],
  allowNation: false,
  floor: 0,
  budget: null,
  maxQuality: null,
  onlyOwned: false,
  bonus: { mastery: 0, resistance: 0, hp: 0, critical: 0 },
};

export type ClassRole = {
  role: Role;
  builds: number;
  reach: 'melee' | 'distance';
  extras: DamageExtra[];
  elements: number;
  targets: { level: number; ap: number; mp: number; range: number; wp: number; critical: number }[];
};
export type Typical = { level: number; builds: number; ap: number; mp: number; wp: number; range: number; critical: number;
  hp: number; mastery: number; resistance: number; aptitudes: { ap: number; mp: number; critical: number } };
export type ClassTemplates = {
  source: string;
  sampled: string;
  classes: { id: number; name: string; roles: ClassRole[] }[];
  typical: Typical[];
};

const forgeBaseKeys = new Set([
  'hp', 'ap', 'mp', 'wp', 'range', 'critical', 'block', 'dodge', 'tackle', 'initiative', 'willpower',
  'mastery_elemental', 'mastery_fire', 'mastery_water', 'mastery_earth', 'mastery_air',
  'mastery_melee', 'mastery_distance', 'mastery_critical', 'mastery_rear', 'mastery_berserk', 'mastery_heal',
  'res_elemental', 'res_fire', 'res_water', 'res_earth', 'res_air', 'res_critical', 'res_rear',
  'armor_given', 'armor_received', 'wisdom', 'prospecting',
]);

/** Character without equipment, as in the game: 50 + 10 HP per level, 6 AP, 3 MP, 6 WP, 3 % critical. */
export function baseCharacter(level: number, aptitudes: Aptitudes, bonus?: Partial<Bonus>, points?: Points) {
  const base: Record<string, number> = {
    hp: 50 + 10 * level + (bonus?.hp ?? 0),
    ap: 6,
    mp: 3,
    wp: 6,
    critical: 3 + (bonus?.critical ?? 0),
  };
  if (bonus?.resistance) base.res_elemental = bonus.resistance;
  if (bonus?.mastery) base.mastery_elemental = bonus.mastery;
  if (points !== undefined) {
    for (const [key, value] of Object.entries(characteristicBonus(clampPoints(points, level)))) {
      if (forgeBaseKeys.has(key) && value) base[key] = (base[key] ?? 0) + value;
    }
  } else {
    base.ap += aptitudes.ap;
    base.mp += aptitudes.mp;
    base.critical += aptitudes.critical;
    if (aptitudes.resistance) base.res_elemental = (base.res_elemental ?? 0) + aptitudes.resistance;
  }
  return base;
}

/** True when `points` is empty or still matches one of the untouched role presets at `level`. */
export function isPresetPoints(points: Points | undefined, level: number): boolean {
  const clamped = clampPoints(points ?? {}, level);
  if (Object.keys(clamped).length === 0) return true;
  const roles: Role[] = ['damage', 'healing', 'defensive', 'support'];
  const reaches: ('melee' | 'distance')[] = ['melee', 'distance'];
  const extraSets: DamageExtra[][] = [[], ['mastery_berserk'], ['mastery_rear'], ['mastery_critical']];
  return roles.some(role => reaches.some(reach => extraSets.some(extras =>
    samePoints(clamped, typicalPoints(level, { role, reach, extras })))));
}

/** Flat resistance that reaches `percent` (Wakfu: each 100 points take 20 % of what is left). */
export function flatForPercent(percent: number) {
  if (percent <= 0) return 0;
  return Math.ceil(100 * Math.log(1 - Math.min(percent, 90) / 100) / Math.log(0.8) - 1e-9);
}
/** Wakfu gear comes in 15-level steps (20, 35 … 170, 185 … 245): the step a build level falls in. */
export const levelBracket = (level: number) => level < 20 ? 0 : 20 + Math.floor((Math.min(level, 245) - 20) / 15) * 15;

export const percentForFlat = (flat: number) => Math.min(90, Math.floor(100 * (1 - Math.pow(0.8, flat / 100)) + 1e-9));

type Target = { kind: 'stat'; key: string } | { kind: 'mastery' } | { kind: 'resistance_min' } | { kind: 'owned' } | { kind: 'savings' };
const priorityTarget = (priority: Priority): Target => priority === 'mastery' ? { kind: 'mastery' }
  : priority === 'resistance' ? { kind: 'resistance_min' } : priority === 'owned' ? { kind: 'owned' }
  : priority === 'price' ? { kind: 'savings' } : { kind: 'stat', key: priority };

/**
 * Unit price per piece the player knows of. From weakest to strongest: the game's average
 * price seen with the reader, the reviewed market catalog, the cheapest offer seen scanning
 * the Mercadillo, then their own latest purchase or sale of it (Mercado), which is real.
 */
/**
 * One price per piece: the **newest** real one. Prices move, so a scan of today beats a
 * purchase of last month, and a purchase of today beats last week's scan (same moment: own
 * trades > scan). Fallbacks when neither is known: the price typed in the Catálogo, and last
 * the game's «precio medio» read from a tooltip, which the game does not keep up to date.
 */
export function knownPrices(records: Movement[], catalog: Catalog | null, averages: Record<number, { kamas: number; at?: number }> = {},
  scanned: Record<number, { kamas: number; at?: number }> = {}) {
  const prices = new Map<number, number>();
  for (const [id, entry] of Object.entries(averages)) if (entry?.kamas > 0) prices.set(Number(id), entry.kamas);
  const listed = new Set<number>();
  for (const candidate of catalog?.candidates ?? []) {
    // The first listing of a piece is the one the player confirmed.
    if (!candidate.option.kamas || listed.has(candidate.item_id)) continue;
    listed.add(candidate.item_id);
    prices.set(candidate.item_id, candidate.option.kamas);
  }
  const newest = new Map<number, { kamas: number; at: number; rank: number }>();
  const offer = (id: number, kamas: number, at: number, rank: number) => {
    if (!(kamas > 0)) return;
    const old = newest.get(id);
    if (!old || at > old.at || (at === old.at && rank >= old.rank)) newest.set(id, { kamas, at, rank });
  };
  for (const [id, entry] of Object.entries(scanned)) offer(Number(id), entry?.kamas, entry?.at ?? 0, 1);
  for (const r of records) {
    if ((r.kind === 'purchase' || r.kind === 'sale') && r.quantity > 0 && r.kamas > 0) offer(r.item_id, Math.round(r.kamas / r.quantity), r.occurred_at, 2);
  }
  for (const [id, entry] of newest) prices.set(id, entry.kamas);
  return prices;
}

export function damageMasteries(form: Pick<ForgeForm, 'classId' | 'reach' | 'extras'>) {
  const main = form.reach === 'melee' ? 'mastery_melee' : 'mastery_distance';
  const converted = classMechanic(form.classId)?.alternateMastery?.[form.reach];
  return converted ? [main, converted, ...form.extras] : [main, ...form.extras];
}

export function buildForgeRequest(form: ForgeForm, index: CatalogIndex, options: {
  level: number; aptitudes: Aptitudes; points?: Points; pinned?: Record<number, number>; banned?: number[]; verified?: Set<number>;
  inventory?: Record<number, number>; prices?: Map<number, number>; socketPrepKamas?: number;
}) {
  const owned = (id: number) => (options.inventory?.[id] ?? 0) > 0;
  const fixed = Object.entries(options.pinned ?? {}).map(([slot, id]) => {
    const position = Number(slot);
    const item = index.items.find(entry => entry.item_id === id && entry.slot_ids.includes(position));
    if (!item?.characteristics) throw new Error(`La pieza fijada ${id} no está disponible en esa ranura del catálogo.`);
    if (item.level > options.level) throw new Error(`${item.name} está fijada y requiere nivel ${item.level}.`);
    if (form.onlyOwned && !owned(id)) throw new Error(`${item.name} está fijada y no figura en tu inventario.`);
    return { position, item };
  });
  for (const [at, { position, item }] of fixed.entries()) {
    const conflict = fixed.slice(0, at).find(other => other.item.name === item.name
      || item.blocked_slots.includes(other.position) || other.item.blocked_slots.includes(position)
      || ((item.rarity === 'epic' || item.rarity === 'relic') && item.rarity === other.item.rarity));
    if (conflict) throw new Error(`Piezas fijadas incompatibles: ${conflict.item.name} y ${item.name}.`);
  }
  const pinnedIds = new Set(fixed.map(({ item }) => item.item_id));
  if (form.onlyOwned && !index.items.some(item => owned(item.item_id))) {
    throw new Error('No tienes piezas anotadas todavía: pulsa una pieza en la lista de equipamiento y cuenta tus copias.');
  }
  if (!form.elements.length) throw new Error('Elige al menos un elemento.');
  if (!form.priorities.length) throw new Error('Elige al menos una prioridad.');
  const { targets } = form;
  const minimums = [
    ...(['ap', 'mp', 'range', 'wp', 'critical'] as const)
      // Range never goes below 0 unless asked: negative range shortens every spell.
      .filter(key => targets[key] > 0 || key === 'range')
      .map(key => ({ target: { kind: 'stat', key }, value: Math.max(0, targets[key]) })),
    ...(targets.resistance > 0 ? [{ target: { kind: 'resistance_min' }, value: flatForPercent(targets.resistance) }] : []),
    ...(form.budget != null ? [{ target: { kind: 'savings' }, value: -form.budget }] : []),
  ];
  // Rarities of one item share its name; the first id stands for all of them.
  const family = new Map<string, number>();
  for (const item of index.items) if (!family.has(item.name)) family.set(item.name, item.item_id);
  const keeps = (item: IndexItem) => owned(item.item_id) || pinnedIds.has(item.item_id);
  // Pieces left out unless owned or pinned: effects we can't compute, over the rarity cap,
  // and (with a budget) the top rarities nobody priced, which would count as free.
  const eligible = (item: IndexItem) => {
    if (form.onlyOwned && !keeps(item)) return false;
    if (keeps(item)) return true;
    if (item.passives) return false;
    const quality = item.quality ?? (item.rarity === 'epic' ? 7 : item.rarity === 'relic' ? 5 : 0);
    if (form.maxQuality != null && quality > form.maxQuality) return false;
    return !(form.budget != null && quality >= 4 && !options.prices?.has(item.item_id));
  };
  return {
    level: options.level,
    min_level: Math.max(0, levelBracket(options.level) - form.floor),
    elements: [...form.elements].sort(),
    damage_masteries: damageMasteries(form),
    base: baseCharacter(options.level, options.aptitudes, form.bonus, options.points),
    minimums,
    priorities: form.priorities.map(priorityTarget),
    pieces: index.items.filter(item => item.characteristics && eligible(item)).map(item => ({
      item_id: item.item_id,
      level: item.level,
      slot_ids: item.slot_ids,
      blocked_slots: item.blocked_slots,
      rarity: item.rarity === 'epic' || item.rarity === 'relic' ? item.rarity : 'ordinary',
      characteristics: item.characteristics,
      unverified: !options.verified?.has(item.item_id),
      nation: Boolean(item.nation),
      owned: owned(item.item_id),
      kamas: (() => {
        const basePrice = options.prices?.get(item.item_id) ?? null;
        const prep = options.socketPrepKamas ?? 0;
        if (prep > 0 && !owned(item.item_id) && item.slot_ids.some(s => isSocketableSlot(s, item.no_shards))) {
          return basePrice !== null ? basePrice + prep : null;
        }
        return basePrice;
      })(),
      family: family.get(item.name),
    })),
    pinned: options.pinned ?? {},
    banned: options.banned ?? [],
    proposals: 3,
    allow_nation: form.allowNation,
  };
}

export type ForgeShortfall = { target: Target; wanted: number; reached: number; impossible: boolean };
/**
 * Nation swords can't be wielded without their nation ring (item text in 1.94:
 * "No se puede portar sin el anillo de ..."). Espada eterna has no such ring.
 */
export const nationRingOf: Record<number, number> = { 26494: 26575, 26495: 26576, 26496: 26577, 26497: 26578 };

/** Nation swords in a set whose ring is missing: the set can't be equipped in the game. */
export function missingNationRings(itemIds: number[]): { sword: number; ring: number }[] {
  const worn = new Set(itemIds);
  return itemIds.flatMap(sword => (nationRingOf[sword] && !worn.has(nationRingOf[sword]) ? [{ sword, ring: nationRingOf[sword] }] : []));
}

export type ForgeProposal = {
  style: 'priority' | 'balanced' | 'alternative';
  items: { slot: number; item_id: number; unverified: boolean; owned: boolean; kamas: number | null }[];
  owned_pieces: number;
  kamas: number;
  unpriced_pieces: number;
  totals: Record<string, number>;
  mastery: number;
  resistance: number[];
  resistance_percent: number[];
  shortfalls: ForgeShortfall[];
  unverified_pieces: number;
};
export type ForgeResult = { proposals: ForgeProposal[]; considered: number; method: string };

export const styleNames: Record<ForgeProposal['style'], { title: string; hint: string }> = {
  priority: { title: 'Prioridad', hint: 'El máximo en el primer objetivo.' },
  balanced: { title: 'Equilibrado', hint: 'Reparte entre los objetivos.' },
  alternative: { title: 'Alternativa', hint: 'Con otras piezas.' },
};

const targetName = (target: Target) => target.kind === 'mastery' ? 'dominio'
  : target.kind === 'resistance_min' ? 'resistencia'
  : target.kind === 'owned' ? 'piezas que tienes'
  : target.kind === 'savings' ? 'presupuesto'
  : ({ ap: 'PA', mp: 'PM', range: 'alcance', wp: 'PW', critical: '% de crítico' } as Record<string, string>)[target.key] ?? target.key;

/** One line per minimum left unmet, telling apart "no set can" from "I did not find one". */
export function describeShortfall(shortfall: ForgeShortfall) {
  if (shortfall.target.kind === 'savings') {
    const cost = -shortfall.reached;
    return `Se pasa del presupuesto: cuesta ${kamasText(cost)} y tienes ${kamasText(-shortfall.wanted)}. Sube el presupuesto o baja algún mínimo.`;
  }
  const resistance = shortfall.target.kind === 'resistance_min';
  const show = (value: number) => resistance ? `${percentForFlat(value)} %` : String(value);
  const what = targetName(shortfall.target);
  return shortfall.impossible
    ? `Imposible con el catálogo: ningún set llega a ${show(shortfall.wanted)} de ${what}. Este llega a ${show(shortfall.reached)}.`
    : `No encontré un set con ${show(shortfall.wanted)} de ${what}; este llega a ${show(shortfall.reached)}. Puede que exista: prueba a fijar piezas.`;
}

export const kamasText = (kamas: number) => `${new Intl.NumberFormat('es').format(kamas)} K`;

/** "Tienes 5 · Comprar 8: 1.250.000 K + 3 sin precio". */
export function costLine(proposal: Pick<ForgeProposal, 'items' | 'owned_pieces' | 'kamas' | 'unpriced_pieces'>) {
  const toBuy = proposal.items.length - proposal.owned_pieces;
  if (toBuy === 0) return 'Ya tienes todas las piezas.';
  const parts = [proposal.kamas > 0 ? kamasText(proposal.kamas) : null, proposal.unpriced_pieces ? `${proposal.unpriced_pieces} sin precio conocido` : null].filter(Boolean);
  return `${proposal.owned_pieces ? `Tienes ${proposal.owned_pieces} · ` : ''}Comprar ${toBuy}: ${parts.join(' + ')}`;
}

/** Estimated socket preparation cost included in a proposal for new non-owned socketable pieces. */
export function socketPrepSummary(
  proposal: Pick<ForgeProposal, 'items'>,
  socketPrepKamas: number | null,
  noShardsOf?: (itemId: number) => boolean,
): { pieces: number; total: number } | null {
  if (!socketPrepKamas || socketPrepKamas <= 0) return null;
  const pieces = proposal.items.filter(item => !item.owned && isSocketableSlot(item.slot, noShardsOf?.(item.item_id))).length;
  if (pieces === 0) return null;
  return { pieces, total: pieces * socketPrepKamas };
}

/** In-game style sheet of any set (the equipped one included), the same way SetForge counts it. */
export function setSheet(
  items: (IndexItem | { characteristics?: Characteristics } | undefined)[],
  form: Pick<ForgeForm, 'classId' | 'elements' | 'reach' | 'extras'>,
  base: Record<string, number>,
  hpPercent = 0,
) {
  const total: Record<string, number> = { ...base };
  const randomMastery = [0, 0, 0, 0, 0];
  const randomResistance = [0, 0, 0, 0, 0];
  for (const item of items) {
    const values: Characteristics = item?.characteristics ?? {};
    for (const [key, value] of Object.entries(values)) {
      if (key === 'random_masteries') for (const spread of value as { value: number; elements: number }[]) randomMastery[spread.elements] += spread.value;
      else if (key === 'random_resistances') for (const spread of value as { value: number; elements: number }[]) randomResistance[spread.elements] += spread.value;
      else total[key] = (total[key] ?? 0) + (value as number);
    }
  }
  if (hpPercent) total.hp = Math.floor((total.hp ?? 0) * (1 + hpPercent / 100));
  const k = form.elements.length || 1;
  const keys = ['fire', 'water', 'earth', 'air'];
  const spread = [1, 2, 3, 4].reduce((sum, n) => sum + Math.trunc(randomMastery[n] * Math.min(n, k) / k), 0);
  const weakest = Math.min(...form.elements.map(e => total[`mastery_${keys[e]}`] ?? 0));
  const mastery = (total.mastery_elemental ?? 0) + (form.elements.length ? weakest : 0) + spread
    + damageMasteries(form).reduce((sum, key) => sum + (total[key] ?? 0), 0);
  const resistance = keys.map(key => (total.res_elemental ?? 0) + (total[`res_${key}`] ?? 0));
  for (let n = 4; n >= 1; n--) {
    let left = randomResistance[n];
    if (n === 4) { resistance.forEach((_, e) => { resistance[e] += left; }); continue; }
    while (left > 0) {
      const step = Math.min(left, 10);
      [0, 1, 2, 3].sort((a, b) => resistance[a] - resistance[b]).slice(0, n).forEach(e => { resistance[e] += step; });
      left -= step;
    }
  }
  return { totals: total, mastery, resistance, resistancePercent: resistance.map(percentForFlat) };
}

/** Typical in-game sheet of real damage builds nearest to `level`. */
export function typicalAt(templates: ClassTemplates, level: number) {
  return templates.typical.reduce((best, row) => Math.abs(row.level - level) < Math.abs(best.level - level) ? row : best, templates.typical[0]);
}

/** Fills the form from what players of this class and role usually build at about this level. */
/**
 * A class with no public builds yet (the newest one): its roles start from what all
 * classes typically reach at each level, and the player adjusts from there.
 */
export function genericClass(typical: Typical[], id: number, name: string): ClassTemplates['classes'][number] {
  const row = (level: number, critical: number | null, range: number) => {
    const at = typical.reduce((best, r) => Math.abs(r.level - level) < Math.abs(best.level - level) ? r : best, typical[0]);
    return { level, ap: Math.round(at.ap), mp: Math.round(at.mp), range, wp: Math.round(at.wp), critical: critical ?? Math.round(at.critical) };
  };
  const targets = (critical: number | null, range: number) => [140, 200, 230].map(level => row(level, critical, range));
  const defaults: Record<Role, { reach: 'melee' | 'distance'; extras: DamageExtra[]; elements: number; critical: number | null }> = {
    damage: { reach: 'melee', extras: [], elements: 2, critical: null },
    healing: { reach: 'distance', extras: ['mastery_heal'], elements: 2, critical: null },
    defensive: { reach: 'melee', extras: [], elements: 1, critical: 0 },
    support: { reach: 'distance', extras: [], elements: 2, critical: null },
  };
  return {
    id, name,
    roles: (['damage', 'healing', 'defensive', 'support'] as const).map(role => {
      const plan = classRolePlan(id, role);
      const base = defaults[role];
      return {
        role, builds: 0,
        reach: plan?.reach ?? base.reach,
        extras: plan?.extras ?? base.extras,
        elements: base.elements,
        targets: targets(base.critical, 0),
      };
    }),
  };
}

export function applyTemplate(form: ForgeForm, role: ClassRole, level: number, classId?: number): ForgeForm {
  const resolvedClass = classId ?? form.classId;
  const plan = classRolePlan(resolvedClass, role.role);
  const targets = role.targets.reduce((best, row) => Math.abs(row.level - level) < Math.abs(best.level - level) ? row : best, role.targets[0]);
  const reach = role.builds > 0 ? role.reach : (plan?.reach ?? role.reach);
  const extras = role.builds > 0 ? role.extras : (plan?.extras ?? role.extras);
  return {
    ...form,
    classId: resolvedClass,
    reach,
    extras,
    elements: form.elements.length === role.elements ? form.elements : [0, 2, 1, 3].slice(0, role.elements).sort(),
    targets: { ...form.targets, ap: targets.ap, mp: targets.mp, range: targets.range, wp: targets.wp, critical: targets.critical },
    priorities: plan
      ? [...plan.priorities]
      : role.role === 'defensive' ? ['resistance', 'hp', 'mastery']
        : role.role === 'healing' ? ['mastery', 'hp', 'resistance']
        // Damage and support: mastery first, whatever order was left from a tank set.
        : ['mastery', 'resistance', 'hp'],
  };
}

/** Goals at `level`: linear between the two closest levels with public builds, or the closest one. */
export function targetsAtLevel(rows: { level: number; ap: number; mp: number; range: number; wp: number; critical: number }[], level: number) {
  const sorted = [...rows].sort((a, b) => a.level - b.level);
  const below = [...sorted].reverse().find(row => row.level <= level);
  const above = sorted.find(row => row.level >= level);
  const pick = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);
  if (below && above && below.level !== above.level) {
    const t = (level - below.level) / (above.level - below.level);
    return { ap: pick(below.ap, above.ap, t), mp: pick(below.mp, above.mp, t), range: pick(below.range, above.range, t),
      wp: pick(below.wp, above.wp, t), critical: pick(below.critical, above.critical, t), from: `entre nv. ${below.level} y ${above.level}` };
  }
  const row = below ?? above ?? sorted[0];
  return { ap: row.ap, mp: row.mp, range: row.range, wp: row.wp, critical: row.critical, from: row.level === level ? `nv. ${row.level}` : `de nv. ${row.level}` };
}
