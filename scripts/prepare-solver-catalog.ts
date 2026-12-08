import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { activeVersion } from './sync-ankama-cdn.ts';

// Stable slot IDs for the Rust API. Each ring placement is a separate variant.
const positions = [
  'FIRST_WEAPON', 'SECOND_WEAPON', 'LEFT_HAND', 'RIGHT_HAND', 'LEGS', 'NECK',
  'BACK', 'BELT', 'HEAD', 'CHEST', 'SHOULDERS', 'ACCESSORY', 'PET', 'MOUNT', 'COSTUME',
] as const;
const slots = new Map<string, number>(positions.map((position, index) => [position, index + 1]));

type Action = { id: number; description?: { en?: string } };
type EquipmentType = { id: number; equipmentPositions: string[]; equipmentDisabledPositions: string[] };
type Effect = { effect: { definition: { actionId: number; params: number[] } } };
type Item = {
  id: number; level: number; name: Record<string, string>;
  baseParameters: { rarity: number; itemTypeId: number };
  equipEffects: Effect[]; properties: number[];
};
type Stats = { ap: number; mp: number; critical: number; resistance: [number, number, number, number] };
type Metric = 'ap' | 'mp' | 'critical' | 'fire_resistance' | 'water_resistance' | 'earth_resistance' | 'air_resistance' | 'all_resistances';
type Rule =
  | { kind: 'stat'; metric: Metric; comparison: 'less' | 'less_or_equal' | 'equal' | 'greater_or_equal' | 'greater'; value: number }
  | { kind: 'all' | 'any'; rules: Rule[] };
type Review = { item_id: number; criteria: Rule | null; unique_group: number | null };
type Price = { item_id: number; median_price_7d: number };
type Market = { server: string; prices: Price[] };

/** Every characteristic an equipment piece can give, as named in Elioscope. */
export const characteristicKeys = [
  'hp', 'ap', 'mp', 'wp', 'range', 'critical', 'block', 'dodge', 'tackle', 'initiative', 'willpower',
  'mastery_elemental', 'mastery_fire', 'mastery_water', 'mastery_earth', 'mastery_air',
  'mastery_melee', 'mastery_distance', 'mastery_critical', 'mastery_rear', 'mastery_berserk', 'mastery_heal',
  'res_elemental', 'res_fire', 'res_water', 'res_earth', 'res_air', 'res_critical', 'res_rear',
  'armor_given', 'armor_received', 'wisdom', 'prospecting',
] as const;
export type Characteristic = typeof characteristicKeys[number];
/** Gains spread over elements the player picks in Wakfu ("Dominio en 2 elementos"). */
export type RandomElements = { value: number; elements: number };
export type Characteristics = Partial<Record<Characteristic, number>> & {
  random_masteries?: RandomElements[];
  random_resistances?: RandomElements[];
};

const characteristicTokens = new Map<string, Characteristic>([
  ['HP', 'hp'], ['AP', 'ap'], ['MP', 'mp'], ['WP', 'wp'], ['RANGE', 'range'], ['FEROCITY', 'critical'],
  ['BLOCK', 'block'], ['DODGE', 'dodge'], ['TACKLE', 'tackle'], ['INIT', 'initiative'], ['WILLPOWER', 'willpower'],
  ['DMG_IN_PERCENT', 'mastery_elemental'], ['DMG_FIRE_PERCENT', 'mastery_fire'], ['DMG_WATER_PERCENT', 'mastery_water'],
  ['DMG_EARTH_PERCENT', 'mastery_earth'], ['DMG_AIR_PERCENT', 'mastery_air'],
  ['MELEE_DMG', 'mastery_melee'], ['RANGED_DMG', 'mastery_distance'], ['CRITICAL_BONUS', 'mastery_critical'],
  ['BACKSTAB_BONUS', 'mastery_rear'], ['BERSERK_DMG', 'mastery_berserk'], ['HEAL_IN_PERCENT', 'mastery_heal'],
  ['RES_IN_PERCENT', 'res_elemental'], ['RES_FIRE_PERCENT', 'res_fire'], ['RES_WATER_PERCENT', 'res_water'],
  ['RES_EARTH_PERCENT', 'res_earth'], ['RES_AIR_PERCENT', 'res_air'], ['CRITICAL_RES', 'res_critical'],
  ['RES_BACKSTAB', 'res_rear'], ['ARMOR_GIVEN', 'armor_given'], ['ARMOR_RECEIVED', 'armor_received'],
  ['WISDOM', 'wisdom'], ['PROSPECTION', 'prospecting'],
]);
/** Wakfu actions that spread a mastery or resistance over N elements chosen by the player. */
/** Pets and mounts grow with their own level; Elioscope always reads them at the maximum. */
export const companionMaxLevel = 50;
/** Stats carried by the generic gain/loss actions 39 and 40 (params[4]). */
const percentParameterKeys = new Map<number, Characteristic>([[120, 'armor_given'], [121, 'armor_received']]);
const randomMastery = 1068;
const randomResistance = 1069;

const metrics = new Set(['ap', 'mp', 'critical', 'fire_resistance', 'water_resistance', 'earth_resistance', 'air_resistance', 'all_resistances']);
const comparisons = new Set(['less', 'less_or_equal', 'equal', 'greater_or_equal', 'greater']);
const statTokens = new Map<string, keyof Omit<Stats, 'resistance'> | number>([
  ['AP', 'ap'], ['MP', 'mp'], ['FEROCITY', 'critical'], ['RES_IN_PERCENT', -1],
  ['RES_FIRE_PERCENT', 0], ['RES_WATER_PERCENT', 1], ['RES_EARTH_PERCENT', 2], ['RES_AIR_PERCENT', 3],
]);

function validRule(rule: unknown, depth = 0): rule is Rule {
  if (depth > 16 || !rule || typeof rule !== 'object' || Array.isArray(rule)) return false;
  const value = rule as Record<string, unknown>;
  if (value.kind === 'stat') {
    return Object.keys(value).length === 4 && typeof value.metric === 'string' && metrics.has(value.metric)
      && typeof value.comparison === 'string' && comparisons.has(value.comparison) && typeof value.value === 'number'
      && Number.isInteger(value.value) && value.value >= -2147483648 && value.value <= 2147483647;
  }
  return (value.kind === 'all' || value.kind === 'any') && Object.keys(value).length === 2
    && Array.isArray(value.rules) && value.rules.length > 0
    && value.rules.every(child => validRule(child, depth + 1));
}

function decodeStats(item: Item, actions: Map<number, Action>, growthLevel?: number) {
  // `stats` stays what the current solver guarantees: random-element gains are left out
  // because they depend on the elements the player picks, so it is a lower bound.
  const stats: Stats = { ap: 0, mp: 0, critical: 0, resistance: [0, 0, 0, 0] };
  const characteristics: Characteristics = {};
  const unresolved = new Set<number>();
  const add = (key: Characteristic, delta: number) => {
    const next = (characteristics[key] ?? 0) + delta;
    if (next) characteristics[key] = next;
    else delete characteristics[key];
  };
  for (const { effect: { definition: { actionId, params } } } of item.equipEffects) {
    const action = actions.get(actionId);
    if (!action || [304, 999, 1020].includes(actionId)) {
      unresolved.add(actionId);
      continue;
    }
    const description = action.description?.en ?? '';
    if (actionId === randomMastery || actionId === randomResistance) {
      // params: [value, per-level growth, number of elements, …]
      const [base, growth, elements] = params;
      const value = grown(base, growth, growthLevel);
      if (value === undefined || !Number.isInteger(elements) || elements < 1 || elements > 4) {
        unresolved.add(actionId);
        continue;
      }
      const list = actionId === randomMastery ? 'random_masteries' : 'random_resistances';
      (characteristics[list] ??= []).push({ value, elements });
      continue;
    }
    if (actionId === 39 || actionId === 40) {
      // These generic actions name the stat in params[4], not in the action text.
      const key = percentParameterKeys.get(params[4]);
      const amount = grown(params[0], params[1] ?? 0, growthLevel);
      if (key === undefined || amount === undefined) unresolved.add(actionId);
      else add(key, actionId === 40 ? -amount : amount);
      continue;
    }
    const token = description.match(/\[#charac (\w+)\]/)?.[1];
    const key = token === undefined ? undefined : characteristicTokens.get(token);
    const stat = token === undefined ? undefined : statTokens.get(token);
    if (key === undefined && stat === undefined) continue;
    const notation = description.match(/\]\s*(-?)\[#1\]/);
    const amount = grown(params[0], params[1] ?? 0, growthLevel);
    if (!notation || amount === undefined) {
      unresolved.add(actionId);
      continue;
    }
    const delta = notation[1] ? -amount : amount;
    if (key !== undefined) add(key, delta);
    if (stat === undefined) continue;
    if (stat === -1) {
      stats.resistance = stats.resistance.map(value => value + delta) as Stats['resistance'];
    } else if (typeof stat === 'number') {
      stats.resistance[stat] += delta;
    } else {
      stats[stat] += delta;
    }
  }
  return { stats, characteristics, unresolved: [...unresolved] };
}

/** Effect value `base + growth × level`. Growth is only read where the level is known (pets, mounts). */
function grown(base: number, growth: number, level?: number): number | undefined {
  if (!Number.isFinite(base) || !Number.isFinite(growth)) return undefined;
  if (growth === 0) return Number.isSafeInteger(base) ? base : undefined;
  if (level === undefined) return undefined;
  return Math.floor(base + growth * level);
}

export function prepareSolverCatalog(
  version: string, items: Item[], types: EquipmentType[], actions: Action[],
  reviews: Review[] = [], market?: Market,
) {
  const typesById = new Map(types.map(type => [type.id, type]));
  const actionsById = new Map(actions.map(action => [action.id, action]));
  const approved = new Map<number, Review>();
  for (const review of reviews) {
    if (!Number.isInteger(review.item_id) || review.item_id < 1 || approved.has(review.item_id)
      || !(review.criteria === null || validRule(review.criteria))
      || !(review.unique_group === null || (
        Number.isInteger(review.unique_group) && review.unique_group > 0 && review.unique_group <= 4294967295
      ))) throw new Error('Revisión de equipamiento inválida o duplicada');
    approved.set(review.item_id, review);
  }
  const prices = new Map<number, number>();
  if (market && (typeof market.server !== 'string' || !market.server.trim())) throw new Error('Mercado sin servidor');
  for (const row of market?.prices ?? []) {
    if (!Number.isInteger(row.item_id) || row.item_id < 1 || prices.has(row.item_id)
      || !Number.isSafeInteger(row.median_price_7d) || row.median_price_7d <= 0) {
      throw new Error('Precio de mercado inválido o duplicado');
    }
    prices.set(row.item_id, row.median_price_7d);
  }

  const equipment = items.flatMap(item => {
    const type = typesById.get(item.baseParameters.itemTypeId);
    if (!type?.equipmentPositions.length) return [];
    const companion = type.equipmentPositions.some(position => position === 'PET' || position === 'MOUNT');
    const { stats, characteristics, unresolved } = decodeStats(item, actionsById, companion ? companionMaxLevel : undefined);
    const eligible = type.equipmentPositions.map(position => slots.get(position));
    const blocked = type.equipmentDisabledPositions.map(position => slots.get(position));
    const relic = item.properties.includes(8) || item.baseParameters.rarity === 5;
    const epic = item.properties.includes(12) || item.baseParameters.rarity === 7;
    const review = approved.get(item.id);
    const reasons = [
      ...(!review ? ['conditions_unverified'] : []),
      ...(unresolved.length ? ['unsupported_effects'] : []),
      ...(eligible.includes(undefined) || blocked.includes(undefined) ? ['unknown_slot'] : []),
      ...(relic && epic ? ['conflicting_rarity'] : []),
      // 23 marks the aptitude pseudo-items. 24 is not "hidden": the official
      // encyclopedia lists those pieces and players wear them (Milubo, Horno…).
      ...(item.properties.includes(23) ? ['hidden_equipment'] : []),
      ...(type.equipmentPositions.includes('COSTUME') ? ['unsupported_equipment_type'] : []),
    ];
    const rarity = relic ? 'relic' : epic ? 'epic' : 'ordinary';
    const candidates = reasons.length || !review ? [] : eligible.map(slot => ({
      item_id: item.id,
      option: { slot, required_level: item.level, kamas: prices.get(item.id) ?? null, shards: 0, rune_level: 0, sublimation: 'none', stats },
      rarity,
      unique_group: review.unique_group,
      blocked_slots: blocked,
      criteria: review.criteria,
    }));
    // Nation weapons (20) and rings (19) need a nation and a PvP rank.
    const nation = item.properties.some(property => property === 19 || property === 20);
    return [{ item_id: item.id, name: item.name, level: item.level, rarity, nation, stats, characteristics, slot_ids: eligible, blocked_slots: blocked, unresolved_action_ids: unresolved, reasons, candidates }];
  });
  if ([...approved.keys()].some(id => !equipment.some(item => item.item_id === id))) {
    throw new Error('La revisión incluye un ítem ajeno al catálogo de equipo');
  }
  return {
    version, server: market?.server ?? null, slots: Object.fromEntries(slots),
    equipment: equipment.map(({ candidates: _candidates, ...item }) => item),
    candidates: equipment.flatMap(item => item.candidates),
  };
}

if (import.meta.main) {
  try {
    const version = activeVersion(process.argv[2]);
    const root = fileURLToPath(new URL('../', import.meta.url));
    const snapshot = join(root, 'apps', 'web', 'public', 'gamedata', version);
    const read = async (file: string) => JSON.parse(await readFile(file, 'utf8'));
    const [manifest, items, types, actions, reviewFile, marketFile] = await Promise.all([
      ...['manifest', 'items', 'equipmentItemTypes', 'actions'].map(name => read(join(snapshot, `${name}.json`))),
      process.argv[3] ? read(process.argv[3]) : null,
      process.argv[4] ? read(process.argv[4]) : null,
    ]);
    if (activeVersion(manifest) !== version || (reviewFile !== null && reviewFile.version !== version)) {
      throw new Error('Versión del snapshot o de la revisión incompatible');
    }
    if (reviewFile !== null && !Array.isArray(reviewFile.items)) throw new Error('Revisión sin ítems');
    if (marketFile !== null && !Array.isArray(marketFile.prices)) throw new Error('Mercado sin precios');
    const catalog = prepareSolverCatalog(version, items, types, actions, reviewFile?.items, marketFile ?? undefined);
    const output = join(root, 'target', 'solver-catalog', version);
    await mkdir(output, { recursive: true });
    await writeFile(join(output, 'catalog.json'), JSON.stringify(catalog));
    console.log(`${catalog.equipment.length} piezas analizadas, ${catalog.candidates.length} variantes listas para el solver.`);
  } catch (error) {
    console.error('No se pudo preparar el catálogo del solver:', error);
    process.exitCode = 1;
  }
}
