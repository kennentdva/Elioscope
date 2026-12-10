/**
 * The Oficios window as in the game: one job at a time, its recipes (level, result, ingredients
 * with what you are missing, XP) and its harvests («Cultivos»), with the same filters and pages.
 * On top of the game: XP with the player's bonuses and the 1.94 XP bands.
 */
import type { ProfessionItem, ProfessionRecipe, ProfessionsIndex } from './builder-data.ts';
import { classifyXpBand, craftXpMultiplier, normalizeSearch, type CraftBonuses, type XpBand } from './professions-logic.ts';

export type IngredientState = 'ok' | 'partial' | 'missing';
export type JobRecipeRow = {
  recipe: ProfessionRecipe;
  result?: ProfessionItem;
  name: string;
  ingredients: { id: number; item?: ProfessionItem; need: number; have: number; state: IngredientState }[];
  /** Every ingredient in stock for at least one craft. */
  possible: boolean;
  band: XpBand;
  /** XP per craft with bonuses; 0 when the job is 30+ levels above the recipe, as the game shows. */
  xp: number;
};
export type JobFilters = {
  query?: string;
  min?: number;
  max?: number;
  possibleOnly?: boolean;
  sort?: 'level-asc' | 'level-desc' | 'xp-desc';
};

export const PAGE_SIZE = 10;

const profCache = new WeakMap<ProfessionsIndex, { byId: Map<number, ProfessionsIndex['items'][number]>; crafted: Set<number> }>();
function profLookups(index: ProfessionsIndex) {
  let cached = profCache.get(index);
  if (!cached) {
    cached = {
      byId: new Map(index.items.map(item => [item.id, item])),
      crafted: new Set(index.recipes.map(recipe => recipe.result_id)),
    };
    profCache.set(index, cached);
  }
  return cached;
}

export function jobRecipeRows(
  index: ProfessionsIndex,
  jobId: number,
  jobLevel: number,
  inventory: Record<number, number>,
  bonuses: CraftBonuses | undefined,
  filters: JobFilters = {},
): JobRecipeRow[] {
  const { byId: items } = profLookups(index);
  const needle = normalizeSearch(filters.query ?? '');
  const multiplier = craftXpMultiplier(bonuses);
  const rows: JobRecipeRow[] = [];
  for (const recipe of index.recipes) {
    if (recipe.job_id !== jobId) continue;
    if (filters.min !== undefined && recipe.level < filters.min) continue;
    if (filters.max !== undefined && recipe.level > filters.max) continue;
    const result = items.get(recipe.result_id);
    const name = result?.name ?? `Objeto ${recipe.result_id}`;
    if (needle && !normalizeSearch(name).includes(needle)) continue;
    const ingredients = recipe.ingredients.map(([id, need]) => {
      const have = inventory[id] ?? 0;
      return { id, item: items.get(id), need, have, state: (have >= need ? 'ok' : have > 0 ? 'partial' : 'missing') as IngredientState };
    });
    const possible = ingredients.every(ingredient => ingredient.state === 'ok') && jobLevel >= recipe.level;
    if (filters.possibleOnly && !possible) continue;
    const band = classifyXpBand(jobLevel, recipe.level);
    const xp = band === 'low' ? 0 : Math.round(recipe.xp * multiplier);
    rows.push({ recipe, result, name, ingredients, possible, band, xp });
  }
  const sort = filters.sort ?? 'level-asc';
  rows.sort((a, b) => sort === 'xp-desc'
    ? b.xp - a.xp || a.recipe.level - b.recipe.level
    : (sort === 'level-desc' ? b.recipe.level - a.recipe.level : a.recipe.level - b.recipe.level) || a.name.localeCompare(b.name, 'es'));
  return rows;
}

/** What a harvesting job collects, by level («Cultivos»). Unlocked: the job is at that level. */
export function jobHarvestRows(index: ProfessionsIndex, jobId: number, jobLevel: number, inventory: Record<number, number>, query = '') {
  const needle = normalizeSearch(query);
  return index.items
    .filter(item => item.harvest?.[0] === jobId && (!needle || normalizeSearch(item.name).includes(needle)))
    .map(item => ({ item, level: item.harvest![1], unlocked: jobLevel >= item.harvest![1], have: inventory[item.id] ?? 0 }))
    .sort((a, b) => a.level - b.level || a.item.name.localeCompare(b.item.name, 'es'));
}

/**
 * «Cultivos» of a job that gathers from monsters (the Peletero has no harvest spots in the game
 * data): the raw ingredients of its recipes that monsters drop. Not crafted, not harvested by any
 * job. With the drop table loaded (`drops`), only what some monster drops, with how many and the
 * best rate; without it, every raw ingredient.
 */
export function jobMonsterResources(
  index: ProfessionsIndex, jobId: number, inventory: Record<number, number>, query = '',
  drops?: ReadonlyMap<number, { monsters: number; bestRate: number }> | null,
) {
  const needle = normalizeSearch(query);
  const { byId, crafted } = profLookups(index);
  const ids = new Set(index.recipes.filter(recipe => recipe.job_id === jobId)
    .flatMap(recipe => recipe.ingredients.map(([id]) => id)));
  return [...ids].flatMap(id => {
    const item = byId.get(id);
    if (!item || crafted.has(id) || item.harvest || (drops && !drops.has(id))) return [];
    if (needle && !normalizeSearch(item.name).includes(needle)) return [];
    return [{ item, level: item.level, unlocked: true, have: inventory[id] ?? 0, drop: drops?.get(id) }];
  }).sort((a, b) => a.level - b.level || a.item.name.localeCompare(b.item.name, 'es'));
}

/** Jobs from highest level to lowest; same level (or none yet), alphabetical. */
export function jobsByLevel<T extends { id: number; name: string }>(jobs: readonly T[], levels: Record<number, number>): T[] {
  return [...jobs].sort((a, b) => (levels[b.id] ?? 0) - (levels[a.id] ?? 0) || a.name.localeCompare(b.name, 'es'));
}

export function paginate<T>(rows: readonly T[], page: number, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(Math.max(1, Math.trunc(page) || 1), pages);
  return { page: current, pages, rows: rows.slice((current - 1) * size, current * size) };
}
