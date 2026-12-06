import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { craftRecipes } from './craft-plan.ts';

test('craftRecipes converts snapshot recipes and rejects recipes without a single result', () => {
  const mapped = craftRecipes([
    {
      id: 9434,
      categoryId: 78,
      level: 15,
      isUpgrade: false,
      ingredients: [
        { itemId: 1846, quantity: 25 },
        { itemId: 18781, quantity: 5 },
      ],
      results: [{ productedItemId: 9257, productedItemQuantity: 1 }],
    },
  ]);

  assert.deepEqual(mapped, [
    {
      id: 9434,
      product: { item_id: 9257, quantity: 1 },
      job_id: 78,
      level: 15,
      upgrade: false,
      ingredients: [
        { item_id: 1846, quantity: 25 },
        { item_id: 18781, quantity: 5 },
      ],
    },
  ]);

  assert.throws(
    () =>
      craftRecipes([
        {
          id: 1,
          categoryId: 78,
          level: 1,
          isUpgrade: false,
          ingredients: [],
          results: [],
        },
      ]),
    /resultado único/i,
  );
});

test('craftRecipes output runs cleanly through the compiled WASM planCraft engine', async () => {
  const mod = await import('../packages/core/pkg/elioscope_core.js');
  const bytes = await readFile(new URL('../packages/core/pkg/elioscope_core_bg.wasm', import.meta.url));
  await mod.default({ module_or_path: bytes });

  const recipes = craftRecipes([
    {
      id: 10,
      categoryId: 78,
      level: 1,
      isUpgrade: false,
      ingredients: [{ itemId: 100, quantity: 2 }],
      results: [{ productedItemId: 200, productedItemQuantity: 3 }],
    },
    {
      id: 20,
      categoryId: 78,
      level: 15,
      isUpgrade: false,
      ingredients: [{ itemId: 200, quantity: 2 }],
      results: [{ productedItemId: 300, productedItemQuantity: 1 }],
    },
  ]);

  const plan = JSON.parse(
    mod.planCraft(
      JSON.stringify({
        recipes,
        targets: [{ item_id: 300, quantity: 2 }],
        inventory: { 200: 1 },
      }),
    ),
  );
  assert.deepEqual(
    plan.steps.map((step: { recipe_id: number; batches: number }) => [step.recipe_id, step.batches]),
    [
      [10, 1],
      [20, 2],
    ],
  );
  assert.deepEqual(plan.missing, { 100: 2 });
  assert.deepEqual(plan.remaining, {});
});
