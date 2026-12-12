import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import type { ProfessionsIndex } from './builder-data.ts';
import {
  applyCraftPlanToInventory,
  applyJobLevelUps,
  craftXpMultiplier,
  normalizeCraftBonuses,
  jobIdByName,
  recipesForHarvest,
  classifyXpBand,
  findInventoryOpportunities,
  findRecipesUsingItem,
  formatHarvestSource,
  formatMissingShoppingList,
  parseResourcePaste,
  planCraftWithEngine,
  recommendLevelingRoute,
  searchProfessionItems, JOB_PICTURE_GFX, PROFESSIONS } from './professions-logic.ts';

const fixtureIndex: ProfessionsIndex = {
  version: '1.94.3.65',
  items: [
    { id: 10, name: 'Madera de fresno', level: 1, rarity: 1, harvest: [71, 1] },
    { id: 11, name: 'Madera de ñiamzamo', level: 20, rarity: 1, harvest: [71, 20] },
    { id: 12, name: 'Mineral de hierro', level: 1, rarity: 1, harvest: [73, 1] },
    { id: 13, name: 'Flor de cardo', level: 1, rarity: 1, harvest: [72, 1] },
    { id: 20, name: 'Tabla rudimentaria', level: 21, rarity: 1 },
    { id: 30, name: 'Anillo de madera', level: 25, rarity: 1 },
    { id: 31, name: 'Amuleto complejo', level: 26, rarity: 2 },
    { id: 32, name: 'Anillo mejorado', level: 25, rarity: 3 },
    { id: 33, name: 'Anillo de plano raro', level: 25, rarity: 2 },
    { id: 40, name: 'Pan de Farle', level: 6, rarity: 1 },
  ],
  recipes: [
    { id: 100, job_id: 71, level: 21, xp: 450, upgrade: false, result_id: 20, result_qty: 2, ingredients: [[10, 4]] },
    { id: 101, job_id: 78, level: 25, xp: 3600, upgrade: false, result_id: 30, result_qty: 1, ingredients: [[10, 5], [12, 2]] },
    { id: 102, job_id: 78, level: 26, xp: 4000, upgrade: false, result_id: 31, result_qty: 1, ingredients: [[20, 2], [11, 4], [12, 3], [13, 2]] },
    { id: 103, job_id: 78, level: 25, xp: 5400, upgrade: true, result_id: 32, result_qty: 1, ingredients: [[30, 1], [12, 5]] },
    { id: 104, job_id: 40, level: 6, xp: 300, upgrade: false, result_id: 40, result_qty: 1, ingredients: [[13, 3]] },
    { id: 105, job_id: 78, level: 25, xp: 9000, upgrade: false, blueprint: true, result_id: 33, result_qty: 1, ingredients: [[10, 2]] },
  ],
};

async function loadWasmEngine() {
  const mod = await import('../../../packages/core/pkg/elioscope_core.js');
  const bytes = await readFile(new URL('../../../packages/core/pkg/elioscope_core_bg.wasm', import.meta.url));
  await mod.default({ module_or_path: bytes });
  return mod;
}

test('searchProfessionItems and parseResourcePaste handle accents, text formats and JSON', () => {
  const found = searchProfessionItems(fixtureIndex.items, 'niamzamo');
  assert.equal(found[0]?.id, 11);

  const pasted = parseResourcePaste(
    [
      '50 Madera de fresno',
      'Madera de ñiamzamo x12',
      'Mineral de hierro: 8',
      '10 5',
      'Recurso inventado x9',
    ].join('\n'),
    fixtureIndex.items,
  );
  assert.deepEqual(
    pasted.matched.map(m => [m.itemId, m.quantity]),
    [
      [10, 55],
      [11, 12],
      [12, 8],
    ],
  );
  assert.deepEqual(pasted.unmatched, ['Recurso inventado x9']);

  const fromJson = parseResourcePaste('{"13": 9, "madera de fresno": 4}', fixtureIndex.items);
  assert.deepEqual(fromJson.matched.map(m => [m.itemId, m.quantity]).sort((a, b) => a[0] - b[0]), [[10, 4], [13, 9]]);
});

test('findInventoryOpportunities surfaces ready-now and almost-ready crafts using owned stock', () => {
  // 1.94: full XP up to 20 levels above the recipe, less until 29, none from 30.
  assert.equal(classifyXpBand(30, 25), 'optimal');
  assert.equal(classifyXpBand(45, 25), 'optimal');
  assert.equal(classifyXpBand(46, 25), 'reduced');
  assert.equal(classifyXpBand(54, 25), 'reduced');
  assert.equal(classifyXpBand(55, 25), 'low');
  assert.equal(classifyXpBand(20, 25), 'locked');

  const result = findInventoryOpportunities(
    fixtureIndex,
    { 71: 25, 78: 30, 40: 10 },
    { 10: 12, 12: 4, 13: 2 },
    { includeBlueprints: false },
  );
  // Can craft: Anillo de madera (2 batches -> 7200 XP) and Tabla rudimentaria (3 batches -> 1350 XP)
  assert.deepEqual(result.readyNow.map(r => [r.recipe.id, r.craftableBatches]), [[101, 2], [100, 3]]);
  // Almost ready: Pan de Farle (has 2/3 Flor de cardo -> 66% covered, missing 1) with harvest provenance
  assert.equal(result.almostReady[0]?.recipe.id, 104);
  assert.equal(result.almostReady[0]?.missing[0]?.missing, 1);
  assert.equal(formatHarvestSource(result.almostReady[0]?.missing[0]?.harvest), 'Herbolario Nv. 1');
  // Upgrade recipe 103 excluded by default
  assert.equal(result.readyNow.some(r => r.recipe.upgrade), false);
});

test('recommendLevelingRoute hides blueprint recipes by default, favors simpler high-stock recipes and exposes harvestability', () => {
  const comfort = recommendLevelingRoute(fixtureIndex, 78, 25, 35, { 10: 10, 12: 4 }, {
    sort: 'comfort',
    jobLevels: { 71: 25, 73: 25 },
  });
  assert.equal(comfort.length, 1);
  assert.equal(comfort[0].recipes.some(r => r.recipe.blueprint), false);
  assert.equal(comfort[0].recipes[0].recipe.id, 101); // Anillo de madera: 100% stock, depth 0, 2 harvestable ingredients
  assert.equal(comfort[0].recipes[0].selfHarvestableCount, 2);
  assert.equal(comfort[0].recipes[0].depth, 0);
  assert.equal(comfort[0].recipes[1].recipe.id, 102); // Amuleto complejo: depth 1, 4 ingredients
  assert.equal(comfort[0].recipes[1].depth, 1);

  const withBp = recommendLevelingRoute(fixtureIndex, 78, 25, 35, {}, { sort: 'xp', includeBlueprints: true });
  assert.equal(withBp[0].recipes[0].recipe.id, 105);
  assert.equal(withBp[0].recipes[0].recipe.blueprint, true);
});

test('findRecipesUsingItem reveals all professions consuming a resource', () => {
  const uses = findRecipesUsingItem(fixtureIndex, 10, { 71: 25, 78: 10 }, { 10: 10, 12: 4 });
  assert.equal(uses.length, 3);
  assert.equal(uses[0].recipe.id, 100); // Unlocked (Leñador 25 >= 21)
  assert.equal(uses[0].unlocked, true);
  assert.equal(uses.some(u => u.recipe.id === 101 && !u.unlocked), true);
});

test('planCraftWithEngine runs WASM planCraft with shared inventory and buy overrides', async () => {
  const engine = await loadWasmEngine();
  const plan = planCraftWithEngine(engine, fixtureIndex, 31, 1, { 10: 4, 12: 3 });
  assert.deepEqual(plan.steps.map(s => [s.recipe_id, s.batches]), [[100, 1], [102, 1]]);
  assert.deepEqual(plan.missing.map(m => [m.item_id, m.quantity]), [[11, 4], [13, 2]]);

  const buyIntermediate = planCraftWithEngine(engine, fixtureIndex, 31, 1, { 10: 4, 12: 3 }, [20]);
  assert.deepEqual(buyIntermediate.steps.map(s => s.recipe_id), [102]);
  assert.equal(buyIntermediate.missing.some(m => m.item_id === 20 && m.quantity === 2), true);
  assert.throws(() => applyCraftPlanToInventory(buyIntermediate, 31, 1), /faltan materiales/i);
  assert.ok(formatMissingShoppingList(buyIntermediate).includes('2 Tabla rudimentaria'));

  // Exact batch + untouched unrelated resource + surplus batch
  const craftSurplus = planCraftWithEngine(engine, fixtureIndex, 20, 1, { 10: 4, 13: 7 });
  assert.deepEqual(applyCraftPlanToInventory(craftSurplus, 20, 1), { 13: 7, 20: 2 });

  // Pre-owned target + 1 crafted batch preserves total owned (1 owned + 1 crafted = 2)
  const craftWithOwned = planCraftWithEngine(engine, fixtureIndex, 30, 2, { 30: 1, 10: 5, 12: 2 });
  assert.deepEqual(applyCraftPlanToInventory(craftWithOwned, 30, 2), { 30: 2 });
});

test('planning a piece with a single upgrade recipe lists its ingredients instead of the finished piece', async () => {
  const engine = await loadWasmEngine();
  const plan = planCraftWithEngine(engine, fixtureIndex, 32, 1, { 30: 1 });
  assert.deepEqual(plan.steps.map(step => step.recipe_id), [103]);
  assert.deepEqual(plan.missing.map(item => [item.item_id, item.quantity]), [[12, 5]]);
});

test('profit of a recipe uses only known prices, and the player price wins', async () => {
  const { recipeProfit, inventoryValue, mergePrices } = await import('./professions-logic.ts');
  const recipe = { ingredients: [[1, 2], [2, 3]] as [number, number][], result_id: 9, result_qty: 2 };
  const prices = mergePrices(new Map([[1, 100], [2, 50], [9, 400]]), { 9: 500 });
  assert.deepEqual(recipeProfit(recipe, prices), { cost: 350, value: 1000, profit: 650, unpriced: [] });
  const noIngredient = recipeProfit(recipe, new Map([[1, 100], [9, 400]]));
  assert.equal(noIngredient.cost, null);
  assert.equal(noIngredient.profit, null);
  assert.deepEqual(noIngredient.unpriced, [2]);
  assert.deepEqual(inventoryValue({ 1: 3, 2: 0, 7: 5 }, prices), { total: 300, priced: 1, unpriced: 1 });
});

test('sorting by profit puts the biggest total earning first', async () => {
  const { findInventoryOpportunities } = await import('./professions-logic.ts');
  const index = {
    version: '1', items: [
      { id: 1, name: 'Trigo', level: 1, rarity: 1 }, { id: 10, name: 'Pan', level: 1, rarity: 1 }, { id: 11, name: 'Bollo', level: 1, rarity: 1 },
    ],
    recipes: [
      { id: 100, job_id: 40, level: 1, xp: 50, upgrade: false, result_id: 10, result_qty: 1, ingredients: [[1, 1]] as [number, number][] },
      { id: 101, job_id: 40, level: 1, xp: 10, upgrade: false, result_id: 11, result_qty: 1, ingredients: [[1, 2]] as [number, number][] },
    ],
  };
  const prices = new Map([[1, 10], [10, 15], [11, 100]]);
  const byXp = findInventoryOpportunities(index, { 40: 10 }, { 1: 10 }, { prices });
  assert.equal(byXp.readyNow[0].resultName, 'Pan');
  const byProfit = findInventoryOpportunities(index, { 40: 10 }, { 1: 10 }, { prices, sortBy: 'profit' });
  assert.equal(byProfit.readyNow[0].resultName, 'Bollo'); // 80 × 5 batches beats 5 × 10
  assert.equal(byProfit.readyNow[0].profit?.profit, 80);
});

test('job level ups from the log raise saved levels once, only for jobs the player entered', () => {
  assert.equal(jobIdByName(' Peletero '), 74);
  assert.equal(jobIdByName('Leñador'), 71);
  const ups = [{ job: 'Peletero', clock: 1000, levels: 1 }, { job: 'Minero', clock: 2000, levels: 1 }];
  const first = applyJobLevelUps({ 74: 41 }, [], ups);
  assert.deepEqual(first?.jobLevels, { 74: 42 }, 'Minero is unknown: the log never says the level itself');
  assert.deepEqual(first?.raised, [{ jobId: 74, level: 42 }]);
  assert.equal(applyJobLevelUps(first!.jobLevels, first!.seen, ups), null, 'the same level up does not count twice');
  const later = applyJobLevelUps(first!.jobLevels, first!.seen, [...ups, { job: 'Peletero', clock: 9000, levels: 2 }]);
  assert.deepEqual(later?.jobLevels, { 74: 44 });
  assert.equal(applyJobLevelUps({ 74: 245 }, [], ups)?.jobLevels[74], 245, 'capped');
});

test('recipesForHarvest links what was gathered to recipes ready with the stock', () => {
  const found = recipesForHarvest(fixtureIndex, { 71: 30, 78: 30, 40: 10 }, { 10: 20, 12: 4 }, [
    { name: 'madera de fresno', quantity: 20 },
    { name: 'Recurso inventado', quantity: 5 },
    { name: 'Flor de cardo', quantity: 3 },
  ]);
  assert.deepEqual(found.map(entry => entry.name), ['madera de fresno', 'Flor de cardo']);
  assert.ok(found[0].recipes.some(entry => entry.recipe.id === 101));
  assert.deepEqual(found[1].recipes.map(entry => entry.recipe.id), [104]);
});

test('craft XP bonuses multiply each other like the game tools measure them', () => {
  assert.equal(craftXpMultiplier(undefined), 1);
  assert.equal(300 * craftXpMultiplier({ guild: 20, booster: false, potion: false, extra: 0 }), 360);
  assert.equal(300 * craftXpMultiplier({ guild: 0, booster: true, potion: false, extra: 0 }), 450);
  assert.equal(300 * craftXpMultiplier({ guild: 0, booster: false, potion: true, extra: 0 }), 600);
  assert.equal(Math.round(300 * craftXpMultiplier({ guild: 20, booster: true, potion: false, extra: 0 })), 540);
  assert.deepEqual(normalizeCraftBonuses({ guild: 99, booster: 'yes', potion: true, extra: -4 }), { guild: 20, booster: false, potion: true, extra: 0 });
  assert.equal(normalizeCraftBonuses(null), undefined);
});

test('every job has its own picture on the web, each a different item of the index', async () => {
  const index = JSON.parse(await readFile(new URL('../public/engine/professions-index.json', import.meta.url), 'utf8')) as { items: { gfx_id: number }[] };
  const known = new Set(index.items.map(item => item.gfx_id));
  for (const job of PROFESSIONS) assert.ok(known.has(JOB_PICTURE_GFX[job.id]), `${job.name} has a picture from the item index`);
  assert.equal(new Set(Object.values(JOB_PICTURE_GFX)).size, PROFESSIONS.length, 'no two jobs share a picture');
});
