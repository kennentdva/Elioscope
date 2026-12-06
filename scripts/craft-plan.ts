import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { activeVersion } from './sync-ankama-cdn.ts';

type SnapshotRecipe = {
  id: number;
  categoryId: number;
  level: number;
  isUpgrade: boolean;
  ingredients: { itemId: number; quantity: number }[];
  results: { productedItemId: number; productedItemQuantity: number }[];
};

export function craftRecipes(recipes: SnapshotRecipe[]) {
  return recipes.map(recipe => {
    if (recipe.results.length !== 1) throw new Error(`Receta ${recipe.id} sin un resultado único.`);
    const [result] = recipe.results;
    return {
      id: recipe.id,
      product: { item_id: result.productedItemId, quantity: result.productedItemQuantity },
      job_id: recipe.categoryId,
      level: recipe.level,
      upgrade: recipe.isUpgrade,
      ingredients: recipe.ingredients.map(row => ({ item_id: row.itemId, quantity: row.quantity })),
    };
  });
}

async function main() {
  const [item, quantity, optionsFile, requestedVersion] = process.argv.slice(2);
  if (!/^\d+$/.test(item ?? '') || !/^\d+$/.test(quantity ?? '')) {
    throw new Error('Uso: pnpm craft <id de objeto> <unidades> [opciones.json] [versión]');
  }
  const directory = new URL('../apps/web/public/gamedata/', import.meta.url);
  const versions = (await readdir(directory, { withFileTypes: true }))
    .filter(entry => entry.isDirectory() && /^\d+(?:\.\d+){1,3}$/.test(entry.name))
    .map(entry => entry.name).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const version = activeVersion(requestedVersion ?? versions.at(-1));
  const snapshot = new URL(`${version}/`, directory);
  const [manifest, recipes, options] = await Promise.all([
    readFile(new URL('manifest.json', snapshot), 'utf8').then(JSON.parse),
    readFile(new URL('recipes.json', snapshot), 'utf8').then(JSON.parse),
    optionsFile ? readFile(optionsFile, 'utf8').then(JSON.parse) : {},
  ]);
  if (activeVersion(manifest) !== version) throw new Error('El manifiesto no coincide con la versión solicitada.');
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new Error('Las opciones deben ser un objeto JSON.');
  const engine = await import('../packages/core/pkg/elioscope_core.js');
  const wasm = await readFile(new URL('../packages/core/pkg/elioscope_core_bg.wasm', import.meta.url));
  await engine.default({ module_or_path: wasm });
  const { inventory = {}, buy = [], recipe_choices = {} } = options;
  const result = engine.planCraft(JSON.stringify({
    recipes: craftRecipes(recipes), targets: [{ item_id: Number(item), quantity: Number(quantity) }],
    inventory, buy, recipe_choices,
  }));
  console.log(JSON.stringify({ version, ...JSON.parse(result) }, null, 2));
}

if (process.argv[1] && process.argv[1] === fileURLToPath(import.meta.url)) main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
