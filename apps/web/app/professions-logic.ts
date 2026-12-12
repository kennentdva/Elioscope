import type { ProfessionItem, ProfessionRecipe, ProfessionsIndex } from './builder-data.ts';

export type ProfessionInfo = {
  id: number;
  name: string;
  kind: 'harvest' | 'craft';
};

export const PROFESSIONS: readonly ProfessionInfo[] = [
  { id: 64, name: 'Campesino', kind: 'harvest' },
  { id: 71, name: 'Leñador', kind: 'harvest' },
  { id: 72, name: 'Herbolario', kind: 'harvest' },
  { id: 73, name: 'Minero', kind: 'harvest' },
  { id: 74, name: 'Peletero', kind: 'harvest' },
  { id: 75, name: 'Pescador', kind: 'harvest' },
  { id: 40, name: 'Panadero', kind: 'craft' },
  { id: 76, name: 'Cocinero', kind: 'craft' },
  { id: 77, name: 'Armero', kind: 'craft' },
  { id: 78, name: 'Joyero', kind: 'craft' },
  { id: 79, name: 'Sastre', kind: 'craft' },
  { id: 80, name: 'Marroquinero', kind: 'craft' },
  { id: 81, name: 'Ebanista', kind: 'craft' },
  { id: 83, name: 'Maestro de armas', kind: 'craft' },
];

/**
 * The picture that stands for each job where the game's own (cut from the player's gui.jar by the
 * desktop app) cannot be: the official item picture of what the job gathers or makes, from the
 * item CDN. The public job icons are all the same bronze medal, so a list of them reads as empty.
 */
export const JOB_PICTURE_GFX: Readonly<Record<number, number>> = {
  64: 3101752, // Paja de trigo
  71: 2751723, // Madera de fresno
  72: 31311451, // Flor de irys
  73: 3011846, // Mineral de hierro
  74: 3052246, // Lana de jalató
  75: 3088106, // Pez miaumiau
  40: 2998212, // Pan de cementeno
  76: 2669251, // Cerveza de Amakna
  77: 1365309, // Coraza de jalató
  78: 57618781, // Gema tosca
  79: 13226396, // Capa de sakuya
  80: 5682248, // Cuero tosco
  81: 57811940, // Escuadrita tosca
  83: 1129430, // Dagas de maderucha
};

const professionMap = new Map(PROFESSIONS.map(job => [job.id, job]));

export function professionName(jobId: number): string {
  return professionMap.get(jobId)?.name ?? `Oficio ${jobId}`;
}

export function formatHarvestSource(harvest?: [number, number]): string | null {
  if (!harvest) return null;
  return `${professionName(harvest[0])} Nv. ${harvest[1]}`;
}

export function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es')
    .replace(/\s+/g, ' ')
    .trim();
}

export function searchProfessionItems(
  items: ProfessionItem[],
  query: string,
  limit = 25,
): ProfessionItem[] {
  const needle = normalizeSearch(query);
  if (!needle) return items.slice(0, limit);
  const numeric = /^\d+$/.test(needle) ? Number(needle) : null;
  const exact: ProfessionItem[] = [];
  const prefix: ProfessionItem[] = [];
  const partial: ProfessionItem[] = [];

  for (const item of items) {
    if (numeric !== null && item.id === numeric) {
      exact.push(item);
      continue;
    }
    const normalized = normalizeSearch(item.name);
    if (normalized === needle) exact.push(item);
    else if (normalized.startsWith(needle)) prefix.push(item);
    else if (normalized.includes(needle)) partial.push(item);
  }
  return [...exact, ...prefix, ...partial].slice(0, limit);
}

export type ParsedResourceMatch = {
  itemId: number;
  name: string;
  quantity: number;
};

export function parseResourcePaste(
  text: string,
  items: ProfessionItem[],
): { matched: ParsedResourceMatch[]; unmatched: string[] } {
  const trimmed = text.trim();
  if (!trimmed) return { matched: [], unmatched: [] };

  const byId = new Map(items.map(item => [item.id, item]));
  const byName = new Map<string, ProfessionItem>();
  for (const item of items) {
    const key = normalizeSearch(item.name);
    const prev = byName.get(key);
    if (!prev || item.rarity < prev.rarity || (item.rarity === prev.rarity && item.id < prev.id)) {
      byName.set(key, item);
    }
  }

  const totals = new Map<number, number>();
  const unmatched: string[] = [];

  const addQty = (item: ProfessionItem, qty: number) => {
    if (!Number.isInteger(qty) || qty <= 0) return false;
    const next = Math.min(999_999_999, (totals.get(item.id) ?? 0) + qty);
    totals.set(item.id, next);
    return true;
  };

  const resolveToken = (rawName: string): ProfessionItem | undefined => {
    const cleaned = rawName.trim();
    if (/^\d+$/.test(cleaned)) return byId.get(Number(cleaned));
    return byName.get(normalizeSearch(cleaned));
  };

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        for (const entry of parsed) {
          if (!entry || typeof entry !== 'object') {
            unmatched.push(String(entry));
            continue;
          }
          const rec = entry as Record<string, unknown>;
          const qty = Number(rec.quantity ?? rec.qty ?? rec.count ?? 0);
          const item = typeof rec.item_id === 'number'
            ? byId.get(rec.item_id)
            : typeof rec.id === 'number'
              ? byId.get(rec.id)
              : typeof rec.name === 'string'
                ? resolveToken(rec.name)
                : undefined;
          if (!item || !addQty(item, qty)) unmatched.push(JSON.stringify(entry));
        }
      } else if (parsed && typeof parsed === 'object') {
        for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
          const qty = Number(value);
          const item = resolveToken(key);
          if (!item || !addQty(item, qty)) unmatched.push(`${key}: ${String(value)}`);
        }
      }
      return {
        matched: [...totals.entries()].map(([itemId, quantity]) => ({
          itemId,
          name: byId.get(itemId)?.name ?? `Objeto ${itemId}`,
          quantity,
        })),
        unmatched,
      };
    } catch {
      // Fall through to line-by-line parsing if not valid JSON.
    }
  }

  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    let itemToken = '';
    let qtyText = '';

    const leadingQty = line.match(/^(\d+)\s*(?:x|×)?\s+(.+)$/i);
    const trailingQty = line.match(/^(.+?)\s*(?:[:;\t,|]|[-–—]|x|×)\s*(\d+)$/i);
    const idAndQty = line.match(/^(\d+)\s*[:;\t,|\s]\s*(\d+)$/);

    if (idAndQty && byId.has(Number(idAndQty[1]))) {
      itemToken = idAndQty[1];
      qtyText = idAndQty[2];
    } else if (trailingQty && resolveToken(trailingQty[1])) {
      itemToken = trailingQty[1];
      qtyText = trailingQty[2];
    } else if (leadingQty && resolveToken(leadingQty[2])) {
      itemToken = leadingQty[2];
      qtyText = leadingQty[1];
    } else if (trailingQty) {
      itemToken = trailingQty[1];
      qtyText = trailingQty[2];
    } else if (leadingQty) {
      itemToken = leadingQty[2];
      qtyText = leadingQty[1];
    }

    const item = itemToken ? resolveToken(itemToken) : undefined;
    const qty = Number(qtyText);
    if (!item || !addQty(item, qty)) {
      unmatched.push(line);
    }
  }

  return {
    matched: [...totals.entries()]
      .map(([itemId, quantity]) => ({
        itemId,
        name: byId.get(itemId)?.name ?? `Objeto ${itemId}`,
        quantity,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    unmatched,
  };
}

export type XpBand = 'optimal' | 'reduced' | 'low' | 'locked';

/**
 * Since 1.94 a recipe gives full XP up to 20 levels above it, less after that and none from
 * 30 levels above; recipes above the job level cannot be crafted. (Basic job recipes come every
 * 15 levels: 1, 21, 36 … 231.)
 */
export const FULL_XP_SPAN = 20;
export const NO_XP_SPAN = 30;

export function classifyXpBand(jobLevel: number, recipeLevel: number): XpBand {
  const diff = jobLevel - recipeLevel;
  if (diff < 0) return 'locked';
  if (diff <= FULL_XP_SPAN) return 'optimal';
  if (diff < NO_XP_SPAN) return 'reduced';
  return 'low';
}

export const xpBandLabels: Record<XpBand, string> = {
  optimal: 'XP completa',
  reduced: 'XP reducida',
  low: 'Sin XP',
  locked: 'Bloqueada',
};

/** XP bonuses the player has (guild 0–20 %, Booster/VIP, Turbo Craft potion, any other %). */
export type CraftBonuses = { guild: number; booster: boolean; potion: boolean; extra: number };
export const NO_CRAFT_BONUSES: CraftBonuses = { guild: 0, booster: false, potion: false, extra: 0 };

/** The bonuses multiply each other: guild ×(1+%), Booster ×1.5, Turbo Craft ×2, extra ×(1+%). */
export function craftXpMultiplier(bonuses: CraftBonuses | undefined): number {
  if (!bonuses) return 1;
  const guild = Math.max(0, Math.min(20, bonuses.guild || 0));
  const extra = Math.max(0, Math.min(500, bonuses.extra || 0));
  return (1 + guild / 100) * (bonuses.booster ? 1.5 : 1) * (bonuses.potion ? 2 : 1) * (1 + extra / 100);
}

export function normalizeCraftBonuses(value: unknown): CraftBonuses | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const data = value as Record<string, unknown>;
  const num = (raw: unknown, max: number) => (typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.min(max, raw)) : 0);
  return { guild: num(data.guild, 20), booster: data.booster === true, potion: data.potion === true, extra: num(data.extra, 500) };
}

const xpBandRank: Record<XpBand, number> = {
  optimal: 3,
  reduced: 2,
  low: 1,
  locked: 0,
};

export function computeRecipeDepths(recipes: ProfessionRecipe[]): Map<number, number> {
  const defaultByResult = new Map<number, ProfessionRecipe>();
  for (const recipe of recipes) {
    if (recipe.upgrade) continue;
    const prev = defaultByResult.get(recipe.result_id);
    if (!prev || recipe.level < prev.level || (recipe.level === prev.level && recipe.id < prev.id)) {
      defaultByResult.set(recipe.result_id, recipe);
    }
  }

  const itemDepth = new Map<number, number>();
  const visiting = new Set<number>();

  const depthOfItem = (itemId: number): number => {
    const cached = itemDepth.get(itemId);
    if (cached !== undefined) return cached;
    const recipe = defaultByResult.get(itemId);
    if (!recipe || visiting.has(itemId)) return 0;
    visiting.add(itemId);
    let maxSub = 0;
    for (const [ingId] of recipe.ingredients) {
      if (defaultByResult.has(ingId)) {
        maxSub = Math.max(maxSub, 1 + depthOfItem(ingId));
      }
    }
    visiting.delete(itemId);
    itemDepth.set(itemId, maxSub);
    return maxSub;
  };

  const recipeDepth = new Map<number, number>();
  for (const recipe of recipes) {
    let maxSub = 0;
    for (const [ingId] of recipe.ingredients) {
      if (defaultByResult.has(ingId)) {
        maxSub = Math.max(maxSub, 1 + depthOfItem(ingId));
      }
    }
    recipeDepth.set(recipe.id, maxSub);
  }
  return recipeDepth;
}

export type MissingIngredient = {
  itemId: number;
  name: string;
  needed: number;
  owned: number;
  missing: number;
  harvest?: [number, number];
};

/** What one craft costs and is worth with the prices the player knows. Never invents a price. */
export type RecipeProfit = {
  /** Ingredients at their price; null while any ingredient has no price. */
  cost: number | null;
  /** The result (times its quantity) at its price; null without a price. */
  value: number | null;
  profit: number | null;
  unpriced: number[];
};

export function recipeProfit(recipe: Pick<ProfessionRecipe, 'ingredients' | 'result_id' | 'result_qty'>, prices: ReadonlyMap<number, number>): RecipeProfit {
  let cost = 0;
  const unpriced: number[] = [];
  for (const [id, qty] of recipe.ingredients) {
    const price = prices.get(id);
    if (price === undefined) unpriced.push(id);
    else cost += price * qty;
  }
  const unit = prices.get(recipe.result_id);
  if (unit === undefined) unpriced.push(recipe.result_id);
  const value = unit === undefined ? null : unit * Math.max(1, recipe.result_qty);
  const costOrNull = unpriced.some(id => id !== recipe.result_id) ? null : cost;
  return { cost: costOrNull, value, profit: value !== null && costOrNull !== null ? value - costOrNull : null, unpriced };
}

/** Kamas the stock is worth at known prices, and how many kinds have no price yet. */
export function inventoryValue(inventory: Record<number, number>, prices: ReadonlyMap<number, number>) {
  let total = 0, priced = 0, unpriced = 0;
  for (const [id, qty] of Object.entries(inventory)) {
    if (qty <= 0) continue;
    const price = prices.get(Number(id));
    if (price === undefined) unpriced += 1;
    else { priced += 1; total += price * qty; }
  }
  return { total, priced, unpriced };
}

/** The player's own prices (Oficios) win over Libro trades and the catalog. */
export function mergePrices(known: ReadonlyMap<number, number>, own: Record<number, number> = {}): Map<number, number> {
  const merged = new Map(known);
  for (const [id, kamas] of Object.entries(own)) if (Number.isFinite(kamas) && kamas > 0) merged.set(Number(id), kamas);
  return merged;
}

export type RecipeOpportunity = {
  recipe: ProfessionRecipe;
  resultName: string;
  resultGfxId?: number;
  jobName: string;
  jobLevel: number;
  xpBand: XpBand;
  craftableBatches: number;
  potentialXpNow: number;
  coverage: number;
  missingTypes: number;
  missing: MissingIngredient[];
  ingredientCount: number;
  totalUnits: number;
  depth: number;
  harvestableCount: number;
  selfHarvestableCount: number;
  comfortScore: number;
  /** Present when prices were given. */
  profit?: RecipeProfit;
};

function evaluateRecipe(
  recipe: ProfessionRecipe,
  jobLevel: number,
  inventory: Record<number, number>,
  itemMap: Map<number, ProfessionItem>,
  depths: Map<number, number>,
  jobLevels: Record<number, number> = {},
): RecipeOpportunity {
  const resultItem = itemMap.get(recipe.result_id);
  const ingredientCount = recipe.ingredients.length;
  let craftableBatches = ingredientCount > 0 ? Infinity : 0;
  let totalUnits = 0;
  let coverageSum = 0;
  let harvestableCount = 0;
  let selfHarvestableCount = 0;
  const missing: MissingIngredient[] = [];

  for (const [ingId, qty] of recipe.ingredients) {
    const ingMeta = itemMap.get(ingId);
    const owned = Math.max(0, inventory[ingId] ?? 0);
    totalUnits += qty;
    craftableBatches = Math.min(craftableBatches, Math.floor(owned / qty));
    coverageSum += Math.min(1, owned / qty);
    if (ingMeta?.harvest) {
      harvestableCount += 1;
      if ((jobLevels[ingMeta.harvest[0]] ?? 0) >= ingMeta.harvest[1]) {
        selfHarvestableCount += 1;
      }
    }
    if (owned < qty) {
      missing.push({
        itemId: ingId,
        name: ingMeta?.name ?? `Objeto ${ingId}`,
        needed: qty,
        owned,
        missing: qty - owned,
        ...(ingMeta?.harvest ? { harvest: ingMeta.harvest } : {}),
      });
    }
  }
  if (!Number.isFinite(craftableBatches)) craftableBatches = 0;
  const coverage = ingredientCount > 0 ? coverageSum / ingredientCount : 0;
  const depth = depths.get(recipe.id) ?? 0;
  const xpBand = classifyXpBand(jobLevel, recipe.level);

  const stockScore = coverage * 60 + Math.min(craftableBatches, 10) * 4;
  const simplicityScore = Math.max(0, 6 - ingredientCount) * 8 + (depth === 0 ? 18 : Math.max(0, 10 - depth * 6));
  const harvestScore = ingredientCount > 0
    ? (selfHarvestableCount / ingredientCount) * 14 + (harvestableCount / ingredientCount) * 6
    : 0;
  const blueprintPenalty = recipe.blueprint ? 25 : 0;
  const xpScore = Math.min(25, Math.log10(Math.max(1, recipe.xp)) * 6);
  const comfortScore = Math.round(stockScore + simplicityScore + harvestScore + xpScore - blueprintPenalty);

  return {
    recipe,
    resultName: resultItem?.name ?? `Objeto ${recipe.result_id}`,
    resultGfxId: resultItem?.gfx_id,
    jobName: professionName(recipe.job_id),
    jobLevel,
    xpBand,
    craftableBatches,
    potentialXpNow: craftableBatches * recipe.xp,
    coverage,
    missingTypes: missing.length,
    missing,
    ingredientCount,
    totalUnits,
    depth,
    harvestableCount,
    selfHarvestableCount,
    comfortScore,
  };
}

export function findInventoryOpportunities(
  index: ProfessionsIndex,
  jobLevels: Record<number, number>,
  inventory: Record<number, number>,
  options: {
    jobId?: number;
    includeUpgrades?: boolean;
    includeBlueprints?: boolean;
    onlyOptimalXp?: boolean;
    ignoreJobLevels?: boolean;
    limit?: number;
    /** Known unit prices by item id: adds cost, value and profit to each recipe. */
    prices?: ReadonlyMap<number, number>;
    /** 'profit' puts the recipes that earn the most kamas (all batches) first. */
    sortBy?: 'xp' | 'profit';
  } = {},
): {
  readyNow: RecipeOpportunity[];
  almostReady: RecipeOpportunity[];
  totalReady: number;
  totalAlmostReady: number;
} {
  const {
    jobId = 0,
    includeUpgrades = false,
    includeBlueprints = true,
    onlyOptimalXp = false,
    ignoreJobLevels = false,
    limit = 30,
    prices,
    sortBy = 'xp',
  } = options;

  const ownedSet = new Set(
    Object.entries(inventory)
      .filter(([, qty]) => qty > 0)
      .map(([id]) => Number(id)),
  );
  if (ownedSet.size === 0) {
    return { readyNow: [], almostReady: [], totalReady: 0, totalAlmostReady: 0 };
  }

  const itemMap = new Map(index.items.map(item => [item.id, item]));
  const depths = computeRecipeDepths(index.recipes);
  const ready: RecipeOpportunity[] = [];
  const almost: RecipeOpportunity[] = [];

  for (const recipe of index.recipes) {
    if (jobId && recipe.job_id !== jobId) continue;
    if (!includeUpgrades && recipe.upgrade) continue;
    if (!includeBlueprints && recipe.blueprint) continue;
    if (!recipe.ingredients.length) continue;

    // Fast skip if player owns zero ingredients of this recipe.
    if (!recipe.ingredients.some(([ingId]) => ownedSet.has(ingId))) continue;

    const jobLevel = ignoreJobLevels ? Math.max(recipe.level, jobLevels[recipe.job_id] ?? recipe.level) : (jobLevels[recipe.job_id] ?? 0);
    if (!ignoreJobLevels && (jobLevel <= 0 || recipe.level > jobLevel)) continue;

    const evaluated = evaluateRecipe(recipe, jobLevel, inventory, itemMap, depths, jobLevels);
    if (prices) evaluated.profit = recipeProfit(recipe, prices);
    if (onlyOptimalXp && evaluated.xpBand !== 'optimal') continue;

    if (evaluated.craftableBatches >= 1) {
      ready.push(evaluated);
    } else if (evaluated.coverage >= 0.4 && evaluated.missingTypes <= 2) {
      almost.push(evaluated);
    }
  }

  const earned = (entry: RecipeOpportunity) => entry.profit?.profit ?? null;
  if (sortBy === 'profit') {
    // Recipes with a known profit first, biggest total (profit × ready batches) on top.
    ready.sort((a, b) => {
      const pa = earned(a), pb = earned(b);
      if (pa === null || pb === null) return (pa === null ? 1 : 0) - (pb === null ? 1 : 0) || b.potentialXpNow - a.potentialXpNow;
      return pb * b.craftableBatches - pa * a.craftableBatches || pb - pa;
    });
  } else ready.sort((a, b) =>
    xpBandRank[b.xpBand] - xpBandRank[a.xpBand]
    || b.potentialXpNow - a.potentialXpNow
    || b.recipe.level - a.recipe.level
    || a.ingredientCount - b.ingredientCount
    || a.resultName.localeCompare(b.resultName, 'es'));

  almost.sort((a, b) =>
    xpBandRank[b.xpBand] - xpBandRank[a.xpBand]
    || b.coverage - a.coverage
    || a.missingTypes - b.missingTypes
    || b.recipe.xp - a.recipe.xp
    || a.resultName.localeCompare(b.resultName, 'es'));

  return {
    readyNow: ready.slice(0, limit),
    almostReady: almost.slice(0, limit),
    totalReady: ready.length,
    totalAlmostReady: almost.length,
  };
}

export type LevelingBracket = {
  fromLevel: number;
  toLevel: number;
  recipes: RecipeOpportunity[];
};

export function recommendLevelingRoute(
  index: ProfessionsIndex,
  jobId: number,
  currentLevel: number,
  targetLevel: number,
  inventory: Record<number, number>,
  options: {
    sort?: 'comfort' | 'inventory' | 'xp';
    includeUpgrades?: boolean;
    includeBlueprints?: boolean;
    jobLevels?: Record<number, number>;
    bracketSize?: number;
    perBracket?: number;
  } = {},
): LevelingBracket[] {
  const {
    sort = 'comfort',
    includeUpgrades = false,
    includeBlueprints = false,
    jobLevels = {},
    bracketSize = 15,
    perBracket = 5,
  } = options;

  const start = Math.max(1, Math.min(245, Math.floor(currentLevel)));
  const end = Math.max(start, Math.min(245, Math.floor(targetLevel)));
  const minRecipeLevel = Math.max(1, start - FULL_XP_SPAN);

  const itemMap = new Map(index.items.map(item => [item.id, item]));
  const depths = computeRecipeDepths(index.recipes);
  const candidates = index.recipes
    .filter(recipe =>
      recipe.job_id === jobId
      && recipe.ingredients.length > 0
      && (includeUpgrades || !recipe.upgrade)
      && (includeBlueprints || !recipe.blueprint)
      && recipe.level >= minRecipeLevel
      && recipe.level <= end
      && recipe.xp > 0,
    )
    .map(recipe => evaluateRecipe(recipe, Math.max(start, recipe.level), inventory, itemMap, depths, jobLevels));

  const comparator = (a: RecipeOpportunity, b: RecipeOpportunity) => {
    if (sort === 'inventory') {
      return b.craftableBatches - a.craftableBatches
        || b.coverage - a.coverage
        || b.comfortScore - a.comfortScore
        || b.recipe.xp - a.recipe.xp;
    }
    if (sort === 'xp') {
      return b.recipe.xp - a.recipe.xp
        || b.comfortScore - a.comfortScore
        || a.ingredientCount - b.ingredientCount;
    }
    return b.comfortScore - a.comfortScore
      || b.coverage - a.coverage
      || a.ingredientCount - b.ingredientCount
      || b.recipe.xp - a.recipe.xp;
  };

  const brackets: LevelingBracket[] = [];
  for (let from = start; from <= end; from += bracketSize) {
    const to = Math.min(end, from + bracketSize - 1);
    const windowLow = Math.max(1, from - FULL_XP_SPAN);
    const inBracket = candidates
      .filter(entry => entry.recipe.level >= windowLow && entry.recipe.level <= to)
      .sort(comparator)
      .slice(0, perBracket);
    if (inBracket.length > 0) {
      brackets.push({ fromLevel: from, toLevel: to, recipes: inBracket });
    }
  }
  return brackets;
}

export function findRecipesUsingItem(
  index: ProfessionsIndex,
  itemId: number,
  jobLevels: Record<number, number>,
  inventory: Record<number, number>,
  includeUpgrades = false,
  limit = 40,
): (RecipeOpportunity & { usedQuantity: number; unlocked: boolean })[] {
  const itemMap = new Map(index.items.map(item => [item.id, item]));
  const depths = computeRecipeDepths(index.recipes);
  const matches: (RecipeOpportunity & { usedQuantity: number; unlocked: boolean })[] = [];

  for (const recipe of index.recipes) {
    if (!includeUpgrades && recipe.upgrade) continue;
    const ing = recipe.ingredients.find(([id]) => id === itemId);
    if (!ing) continue;
    const jobLevel = jobLevels[recipe.job_id] ?? 0;
    const unlocked = jobLevel >= recipe.level && jobLevel > 0;
    const evaluated = evaluateRecipe(recipe, unlocked ? jobLevel : recipe.level, inventory, itemMap, depths, jobLevels);
    matches.push({
      ...evaluated,
      xpBand: unlocked ? classifyXpBand(jobLevel, recipe.level) : 'locked',
      usedQuantity: ing[1],
      unlocked,
    });
  }

  matches.sort((a, b) =>
    Number(b.unlocked) - Number(a.unlocked)
    || xpBandRank[b.xpBand] - xpBandRank[a.xpBand]
    || b.craftableBatches - a.craftableBatches
    || b.coverage - a.coverage
    || b.recipe.xp - a.recipe.xp
    || a.resultName.localeCompare(b.resultName, 'es'));

  return matches.slice(0, limit);
}

export type CraftPlanOutput = {
  steps: {
    recipe_id: number;
    item_id: number;
    item_name: string;
    job_id: number;
    job_name: string;
    level: number;
    batches: number;
    produced: number;
  }[];
  missing: { item_id: number; item_name: string; quantity: number; harvest?: [number, number] }[];
  remaining: { item_id: number; item_name: string; quantity: number }[];
};

export function planCraftWithEngine(
  engine: { planCraft: (json: string) => string },
  index: ProfessionsIndex,
  targetItemId: number,
  quantity: number,
  inventory: Record<number, number>,
  buyIds: number[] = [],
  recipeChoices: Record<number, number> = {},
): CraftPlanOutput {
  const itemMap = new Map(index.items.map(item => [item.id, item]));
  const positiveInventory = Object.fromEntries(
    Object.entries(inventory).filter(([, qty]) => Number.isInteger(qty) && qty > 0),
  );
  const targetRecipes = index.recipes.filter(recipe => recipe.result_id === targetItemId);
  const onlyRecipe = targetRecipes.length === 1 ? targetRecipes[0] : undefined;
  const choices = onlyRecipe?.upgrade && !Object.hasOwn(recipeChoices, targetItemId)
    ? { ...recipeChoices, [targetItemId]: onlyRecipe.id }
    : recipeChoices;
  const payload = {
    recipes: index.recipes.map(recipe => ({
      id: recipe.id,
      product: { item_id: recipe.result_id, quantity: recipe.result_qty },
      job_id: recipe.job_id,
      level: recipe.level,
      upgrade: recipe.upgrade,
      ingredients: recipe.ingredients.map(([item_id, qty]) => ({ item_id, quantity: qty })),
    })),
    targets: [{ item_id: targetItemId, quantity }],
    inventory: positiveInventory,
    buy: buyIds,
    recipe_choices: choices,
  };
  const raw = JSON.parse(engine.planCraft(JSON.stringify(payload))) as {
    steps: { recipe_id: number; item_id: number; job_id: number; level: number; batches: number; produced: number }[];
    missing: Record<string, number>;
    remaining: Record<string, number>;
  };
  const nameOf = (id: number) => itemMap.get(id)?.name ?? `Objeto ${id}`;
  return {
    steps: raw.steps.map(step => ({
      ...step,
      item_name: nameOf(step.item_id),
      job_name: professionName(step.job_id),
    })),
    missing: Object.entries(raw.missing)
      .map(([id, qty]) => {
        const meta = itemMap.get(Number(id));
        return {
          item_id: Number(id),
          item_name: meta?.name ?? `Objeto ${id}`,
          quantity: qty,
          ...(meta?.harvest ? { harvest: meta.harvest } : {}),
        };
      })
      .sort((a, b) => b.quantity - a.quantity || a.item_name.localeCompare(b.item_name, 'es')),
    remaining: Object.entries(raw.remaining)
      .map(([id, qty]) => ({ item_id: Number(id), item_name: nameOf(Number(id)), quantity: qty }))
      .sort((a, b) => a.item_name.localeCompare(b.item_name, 'es')),
  };
}

export function applyCraftPlanToInventory(
  plan: CraftPlanOutput,
  targetItemId: number,
  targetQuantity: number,
): Record<number, number> {
  if (plan.missing.length > 0) {
    throw new Error('Faltan materiales para completar esta fabricación.');
  }
  if (!Number.isInteger(targetQuantity) || targetQuantity <= 0) {
    throw new Error('Cantidad objetivo inválida.');
  }
  const next: Record<number, number> = {};
  for (const entry of plan.remaining) {
    if (entry.quantity > 0) next[entry.item_id] = entry.quantity;
  }
  next[targetItemId] = Math.min(4_294_967_295, (next[targetItemId] ?? 0) + targetQuantity);
  return next;
}

export function formatMissingShoppingList(plan: CraftPlanOutput): string {
  return plan.missing.map(item => `${item.quantity} ${item.item_name}`).join('\n');
}

/** Job names as the game writes them in the log, in the languages Elioscope reads. */
const JOB_ALIASES: Record<string, number> = {
  campesino: 64, farmer: 64, paysan: 64,
  'leñador': 71, lumberjack: 71, 'bûcheron': 71,
  herbolario: 72, herbalist: 72, herboriste: 72,
  minero: 73, miner: 73, mineur: 73,
  peletero: 74, trapper: 74, trappeur: 74,
  pescador: 75, fisherman: 75, 'pêcheur': 75,
  panadero: 40, baker: 40, boulanger: 40,
  cocinero: 76, chef: 76, cuisinier: 76,
  armero: 77, armorer: 77, armurier: 77,
  joyero: 78, jeweler: 78, bijoutier: 78,
  sastre: 79, tailor: 79, tailleur: 79,
  marroquinero: 80, leatherdealer: 80, maroquinier: 80,
  ebanista: 81, handyman: 81, 'ébéniste': 81,
  'maestro de armas': 83, 'weapons master': 83, "maître d'armes": 83,
};

export function jobIdByName(name: string): number | undefined {
  return JOB_ALIASES[name.trim().toLocaleLowerCase('es')];
}

/**
 * Adds the job level ups read from the log to the saved levels, once each.
 * Only jobs the player already entered move: the log says "+1 nivel", never the level itself.
 */
export function applyJobLevelUps(
  jobLevels: Record<number, number>,
  seen: readonly string[],
  ups: readonly { job: string; clock: number; levels: number }[],
): { jobLevels: Record<number, number>; seen: string[]; raised: { jobId: number; level: number }[] } | null {
  const known = new Set(seen);
  const next = { ...jobLevels };
  const added: string[] = [];
  const raised: { jobId: number; level: number }[] = [];
  for (const up of ups) {
    const key = `${up.job}|${up.clock}`;
    if (known.has(key)) continue;
    known.add(key);
    added.push(key);
    const jobId = jobIdByName(up.job);
    if (jobId === undefined || !(next[jobId] > 0) || !(up.levels > 0)) continue;
    next[jobId] = Math.min(245, next[jobId] + up.levels);
    raised.push({ jobId, level: next[jobId] });
  }
  if (!added.length) return null;
  return { jobLevels: next, seen: [...seen, ...added].slice(-50), raised };
}

/**
 * «¿Qué fabrico con lo farmeado?»: recipes the session's harvest takes part in that the
 * player can craft now. Items are matched by name (the log gives names). What was gathered
 * is in the bag even if the saved stock is older, so each harvested item counts at least that much.
 */
export function recipesForHarvest(
  index: ProfessionsIndex,
  jobLevels: Record<number, number>,
  inventory: Record<number, number>,
  harvested: readonly { name: string; quantity: number }[],
  options: { prices?: ReadonlyMap<number, number>; limit?: number } = {},
): { name: string; quantity: number; recipes: RecipeOpportunity[] }[] {
  const idsByName = new Map<string, number>();
  for (const item of index.items) {
    const name = item.name?.trim().toLocaleLowerCase('es');
    if (name && !idsByName.has(name)) idsByName.set(name, item.id);
  }
  const stock = { ...inventory };
  const harvestedIds: (number | undefined)[] = harvested.map(harvest => {
    const id = idsByName.get(harvest.name.trim().toLocaleLowerCase('es'));
    if (id !== undefined) stock[id] = Math.max(stock[id] ?? 0, harvest.quantity);
    return id;
  });
  const ready = findInventoryOpportunities(index, jobLevels, stock, { prices: options.prices, sortBy: 'profit', limit: 500 }).readyNow;
  const out: { name: string; quantity: number; recipes: RecipeOpportunity[] }[] = [];
  for (const [position, harvest] of harvested.entries()) {
    const id = harvestedIds[position];
    if (id === undefined) continue;
    const recipes = ready.filter(found => found.recipe.ingredients.some(([itemId]) => itemId === id)).slice(0, options.limit ?? 3);
    if (recipes.length) out.push({ name: harvest.name, quantity: harvest.quantity, recipes });
  }
  return out;
}
