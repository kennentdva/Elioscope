import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { prepareSolverCatalog } from '../../../scripts/prepare-solver-catalog.ts';
import { activeVersion } from '../../../scripts/sync-ankama-cdn.ts';

const from = new URL('../../../packages/core/pkg/', import.meta.url);
const to = new URL('../public/engine/', import.meta.url);
await mkdir(to, { recursive: true });
for (const file of ['elioscope_core.js', 'elioscope_core_bg.wasm']) {
  await copyFile(new URL(file, from), new URL(file, to));
}

// Stage compact real equipment index for the web explorer when a local gamedata snapshot exists.
const gamedataDir = new URL('../public/gamedata/', import.meta.url);
let entries = [];
try {
  entries = await readdir(gamedataDir, { withFileTypes: true });
} catch (error) {
  if (!error || typeof error !== 'object' || error.code !== 'ENOENT') throw error;
}
const dirs = entries
  .filter(entry => entry.isDirectory() && /^\d+(?:\.\d+){1,3}$/.test(entry.name))
  .map(entry => entry.name)
  .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
const latest = dirs.at(-1);
if (latest) {
  const snap = new URL(`${latest}/`, gamedataDir);
  const readJson = async (name) => JSON.parse(await readFile(new URL(`${name}.json`, snap), 'utf8'));
  const [manifest, items, types, actions, states] = await Promise.all([
    readJson('manifest'),
    readJson('items'),
    readJson('equipmentItemTypes'),
    readJson('actions'),
    readJson('states'),
  ]);
  const version = activeVersion(manifest);
  const preview = prepareSolverCatalog(version, items, types, actions);
  const graphics = new Map(items.map(item => [item.id, item.gfxId]));
  // Wakfu rarity 0–7 (común … épico), used to colour item frames like the game does.
  const qualities = new Map(items.map(item => [item.id, item.rarity ?? item.baseParameters?.rarity]));
  const maxShards = new Map(items.map(item => [item.id, item.baseParameters?.maximumShardSlotNumber ?? 0]));
  const socketableSlots = new Set([1, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  // Innate states and level-scaled effects (actions 304/999/1020) are not computed: those
  // pieces stay searchable with their plain stats, flagged by `passives`.
  const passiveActions = new Set([304, 999, 1020]);
  const stateNames = new Map(states.map(state => [state.id, state.name?.es ?? state.name?.en ?? state.name?.fr]));
  const itemsById = new Map(items.map(item => [item.id, item]));
  const equipmentTypes = Object.fromEntries(types.flatMap(type => {
    const name = type.name?.es ?? type.name?.en ?? type.name?.fr;
    return name ? [[type.id, name.replace(/\{\[~1\]\?[^:}]*:([^}]*)\}/g, '$1')]] : [];
  }));
  const passivesOf = item => {
    const labels = [];
    for (const { effect } of itemsById.get(item.item_id)?.equipEffects ?? []) {
      const { actionId, params } = effect.definition;
      if (!passiveActions.has(actionId)) continue;
      const text = actionId === 304 ? stateNames.get(params[0]) : (effect.description?.es ?? effect.description?.en)?.replace(/\[#charac \w+\]\s*/g, '').replace(/\s*\(\[lv\]\)/g, '').trim();
      if (text && !labels.includes(text)) labels.push(text);
    }
    return labels.length ? labels : ['Efecto pasivo'];
  };
  const onlyPassiveGaps = item => item.unresolved_action_ids.length > 0 && item.unresolved_action_ids.every(id => passiveActions.has(id));
  const reviewable = preview.equipment
    .filter(item => {
      const rest = item.reasons.filter(reason => reason !== 'conditions_unverified' && !(reason === 'unsupported_effects' && onlyPassiveGaps(item)));
      return rest.length === 0 && item.reasons.includes('conditions_unverified');
    })
    .map(item => ({
      item_id: item.item_id,
      gfx_id: graphics.get(item.item_id),
      name: item.name.es ?? item.name.en ?? item.name.fr ?? `Objeto ${item.item_id}`,
      level: item.level,
      rarity: item.rarity,
      quality: qualities.get(item.item_id),
      equipment_type_id: itemsById.get(item.item_id)?.baseParameters?.itemTypeId,
      slot_ids: item.slot_ids,
      blocked_slots: item.blocked_slots,
      stats: item.stats,
      characteristics: item.characteristics,
      ...(item.nation ? { nation: true } : {}),
      ...(onlyPassiveGaps(item) ? { passives: passivesOf(item) } : {}),
      ...(item.slot_ids.some(s => socketableSlots.has(s)) && maxShards.get(item.item_id) === 0 ? { no_shards: true } : {}),
    }))
    .sort((a, b) => b.level - a.level || a.name.localeCompare(b.name, 'es'));
  const sublimations = items
    .filter(item => item.sublimationParameters)
    .map(item => {
      const sub = item.sublimationParameters;
      const params = item.equipEffects?.[0]?.effect?.definition?.params ?? [];
      const desc = item.description?.es ?? item.description?.en ?? item.description?.fr ?? '';
      const stackMatch = /(?:nivel de|Acumulaci[oó]n m[aá]x\.?:|level|Max Stacking:)\s*(\d+)/i.exec(desc);
      return {
        id: item.id,
        name: item.name?.es ?? item.name?.en ?? item.name?.fr ?? `Sublimación ${item.id}`,
        ...(item.gfxId ? { gfx_id: item.gfxId } : {}),
        pattern: Array.isArray(sub.slotColorPattern) ? sub.slotColorPattern.filter(c => c === 1 || c === 2 || c === 3) : [],
        ...(sub.isEpic ? { epic: true } : {}),
        ...(sub.isRelic ? { relic: true } : {}),
        level: Number.isInteger(params[2]) && params[2] > 0 ? params[2] : 1,
        ...(Number.isInteger(params[0]) && params[0] > 0 ? { state_id: params[0] } : {}),
        ...(stackMatch ? { max_stack: Number(stackMatch[1]) } : {}),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'es') || a.id - b.id);
  await writeFile(
    new URL('catalog-index.json', to),
    JSON.stringify({ version, equipment_types: equipmentTypes, items: reviewable, sublimations }),
    'utf8',
  );

  // Stage compact professions/recipes index for the Oficios tab (combining items + jobsItems + harvest + blueprints).
  const recipes = await readJson('recipes');
  const readOptionalSource = async (name) => {
    for (const candidate of [
      new URL(`${name}.json`, snap),
      new URL(`../../../target/ankama-source/${latest}/${name}.json`, import.meta.url),
    ]) {
      try {
        return JSON.parse(await readFile(candidate, 'utf8'));
      } catch (error) {
        if (!error || typeof error !== 'object' || error.code !== 'ENOENT') throw error;
      }
    }
    return [];
  };
  const [jobsItems, collectibleResources, harvestLoots, blueprints] = await Promise.all([
    readOptionalSource('jobsItems'),
    readOptionalSource('collectibleResources'),
    readOptionalSource('harvestLoots'),
    readOptionalSource('blueprints'),
  ]);

  // Build item_id -> [job_id, min_level] provenance (direct harvest takes precedence over bonus loot).
  const lootByList = new Map();
  for (const row of harvestLoots) {
    if (!Number.isSafeInteger(row.listId) || !Number.isSafeInteger(row.itemId)) continue;
    const list = lootByList.get(row.listId) ?? [];
    list.push(row.itemId);
    lootByList.set(row.listId, list);
  }
  const directHarvest = new Map();
  const bonusHarvest = new Map();
  const recordHarvest = (map, itemId, jobId, level) => {
    if (!Number.isSafeInteger(itemId) || itemId <= 0 || !Number.isSafeInteger(jobId)) return;
    const lvl = Number.isSafeInteger(level) && level >= 0 ? level : 0;
    const prev = map.get(itemId);
    if (!prev || lvl < prev[1] || (lvl === prev[1] && jobId < prev[0])) {
      map.set(itemId, [jobId, lvl]);
    }
  };
  for (const row of collectibleResources) {
    if (row.collectItemId) recordHarvest(directHarvest, row.collectItemId, row.skillId, row.skillLevelRequired);
    for (const lootItemId of lootByList.get(row.collectLootListId) ?? []) {
      recordHarvest(bonusHarvest, lootItemId, row.skillId, row.skillLevelRequired);
    }
  }
  const blueprintRecipeIds = new Set();
  for (const row of blueprints) {
    for (const recipeId of row.recipeId ?? []) {
      if (Number.isSafeInteger(recipeId)) blueprintRecipeIds.add(recipeId);
    }
  }

  const cleanTitle = (value) => value.replace(/\{\[~1\]\?([^:}]*):([^}]*)\}/g, '$2').trim();
  const itemMeta = new Map();
  for (const entry of jobsItems) {
    const def = entry.definition ?? entry;
    const rawName = entry.title?.es ?? entry.title?.en ?? entry.title?.fr ?? entry.name?.es ?? entry.name?.en;
    if (!Number.isSafeInteger(def.id)) continue;
    itemMeta.set(def.id, {
      id: def.id,
      name: rawName ? cleanTitle(rawName) : `Objeto ${def.id}`,
      ...(def.graphicParameters?.gfxId ? { gfx_id: def.graphicParameters.gfxId } : {}),
      level: Number.isSafeInteger(def.level) ? def.level : 0,
      rarity: Number.isSafeInteger(def.rarity) ? def.rarity : 0,
    });
  }
  for (const entry of items) {
    const rawName = entry.name?.es ?? entry.name?.en ?? entry.name?.fr;
    itemMeta.set(entry.id, {
      id: entry.id,
      name: rawName ? cleanTitle(rawName) : `Objeto ${entry.id}`,
      ...(entry.gfxId ? { gfx_id: entry.gfxId } : {}),
      level: Number.isSafeInteger(entry.level) ? entry.level : 0,
      rarity: Number.isSafeInteger(entry.baseParameters?.rarity) ? entry.baseParameters.rarity : 0,
    });
  }
  const referencedIds = new Set();
  const compactRecipes = [];
  for (const recipe of recipes) {
    if (!Array.isArray(recipe.results) || recipe.results.length !== 1) continue;
    const [result] = recipe.results;
    const ingredients = (recipe.ingredients ?? [])
      .slice()
      .sort((a, b) => (a.ingredientOrder ?? 0) - (b.ingredientOrder ?? 0))
      .map(ing => [ing.itemId, ing.quantity]);
    referencedIds.add(result.productedItemId);
    for (const [ingId] of ingredients) referencedIds.add(ingId);
    compactRecipes.push({
      id: recipe.id,
      job_id: recipe.categoryId,
      level: recipe.level,
      xp: recipe.xpRatio ?? 0,
      upgrade: Boolean(recipe.isUpgrade),
      ...(blueprintRecipeIds.has(recipe.id) ? { blueprint: true } : {}),
      result_id: result.productedItemId,
      result_qty: result.productedItemQuantity,
      ingredients,
    });
  }
  const compactItems = [...referencedIds]
    .map(id => {
      const base = itemMeta.get(id) ?? { id, name: `Objeto ${id}`, level: 0, rarity: 0 };
      const harvest = directHarvest.get(id) ?? bonusHarvest.get(id);
      return harvest ? { ...base, harvest } : base;
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'es') || a.id - b.id);
  const hasOptionalSources = jobsItems.length > 0 || collectibleResources.length > 0 || blueprints.length > 0;
  const readStagedVersion = async (file) => {
    try {
      return JSON.parse(await readFile(new URL(file, to), 'utf8'));
    } catch {
      return null;
    }
  };
  const existingProfessions = !hasOptionalSources ? await readStagedVersion('professions-index.json') : null;
  if (!existingProfessions || existingProfessions.version !== version) {
    await writeFile(
      new URL('professions-index.json', to),
      JSON.stringify({ version, items: compactItems, recipes: compactRecipes }),
      'utf8',
    );
  }

  // Stage full tradeable item directory (equipment + resources + consumables) for MarketReview & history names.
  const marketItems = [...itemMeta.values()]
    .map(item => ({ id: item.id, name: item.name, level: item.level }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es') || a.id - b.id);
  const existingMarket = !hasOptionalSources ? await readStagedVersion('market-items.json') : null;
  if (!existingMarket || existingMarket.version !== version || existingMarket.items?.length <= marketItems.length) {
    await writeFile(
      new URL('market-items.json', to),
      JSON.stringify({ version, items: marketItems }),
      'utf8',
    );
  }
}
