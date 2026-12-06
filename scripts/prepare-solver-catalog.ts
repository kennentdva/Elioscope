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

function decodeStats(item: Item, actions: Map<number, Action>) {
  const stats: Stats = { ap: 0, mp: 0, critical: 0, resistance: [0, 0, 0, 0] };
  const unresolved = new Set<number>();
  for (const { effect: { definition: { actionId, params } } } of item.equipEffects) {
    const action = actions.get(actionId);
    if (!action || [304, 999, 1020, 1069].includes(actionId)) {
      unresolved.add(actionId);
      continue;
    }
    const description = action.description?.en ?? '';
    const token = description.match(/\[#charac (\w+)\]/)?.[1];
    const stat = token === undefined ? undefined : statTokens.get(token);
    if (stat === undefined) continue;
    const notation = description.match(/\]\s*(-?)\[#1\]/);
    if (!notation || !Number.isSafeInteger(params[0]) || params[1] !== 0) {
      unresolved.add(actionId);
      continue;
    }
    const delta = notation[1] ? -params[0] : params[0];
    if (stat === -1) {
      stats.resistance = stats.resistance.map(value => value + delta) as Stats['resistance'];
    } else if (typeof stat === 'number') {
      stats.resistance[stat] += delta;
    } else {
      stats[stat] += delta;
    }
  }
  return { stats, unresolved: [...unresolved] };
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
    const { stats, unresolved } = decodeStats(item, actionsById);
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
      ...(item.properties.some(property => property === 23 || property === 24) ? ['hidden_equipment'] : []),
      ...(type.equipmentPositions.some(position => ['PET', 'MOUNT', 'COSTUME'].includes(position)) ? ['unsupported_equipment_type'] : []),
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
    return [{ item_id: item.id, name: item.name, level: item.level, rarity, stats, slot_ids: eligible, blocked_slots: blocked, unresolved_action_ids: unresolved, reasons, candidates }];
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
