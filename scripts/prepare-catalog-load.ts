import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { activeVersion, download } from './sync-ankama-cdn.ts';

type Localized = Partial<Record<'es' | 'en' | 'fr' | 'pt', string>>;
type Item = {
  id: number; name: Localized; description?: Localized; level: number;
  baseParameters: { rarity: number; itemTypeId: number };
  gfxId: number | null; equipEffects?: unknown[]; useParameters?: unknown;
  useCriteria?: unknown; shardsParameters?: unknown; sublimationParameters?: unknown;
};
type JobItem = {
  definition: { id: number; level: number; rarity: number; itemTypeId: number; graphicParameters?: { gfxId?: number } };
  title: Localized; description?: Localized;
};
type EquipmentType = { id: number; equipmentPositions: string[]; equipmentDisabledPositions: string[] };
type State = { id: number; name: Localized; description?: Localized; stateType?: string; effects?: unknown };
type Recipe = {
  id: number; categoryId: number; level: number;
  ingredients: { itemId: number; quantity: number; ingredientOrder: number }[];
  results: { productedItemId: number; productedItemQuantity: number }[];
};

async function rows<T>(snapshot: string, dataset: string): Promise<T[]> {
  const value: unknown = JSON.parse(await readFile(join(snapshot, `${dataset}.json`), 'utf8'));
  if (!Array.isArray(value) || value.length === 0) throw new Error(`${dataset}: catálogo vacío o inválido`);
  return value as T[];
}

function sqlText(value: string) {
  return `'${value.replaceAll("'", "''")}'`;
}

function upsert(table: string, columns: Record<string, string>, rows: object[]) {
  const names = Object.keys(columns);
  const fields = names.join(', ');
  const types = Object.entries(columns).map(([name, type]) => `${name} ${type}`).join(', ');
  const changes = names.filter(name => name !== 'id').map(name => `${name} = EXCLUDED.${name}`);
  return `INSERT INTO ${table} (${fields})
SELECT ${fields}
FROM jsonb_to_recordset(${sqlText(JSON.stringify(rows))}::jsonb) AS incoming(${types})
ON CONFLICT (id) DO UPDATE SET ${changes.join(', ')};
`;
}

export async function prepareCatalogLoad(snapshot: string, jobItems: JobItem[]) {
  const manifest: unknown = JSON.parse(await readFile(join(snapshot, 'manifest.json'), 'utf8'));
  const version = activeVersion(manifest);
  const [equipment, types, states, recipes] = await Promise.all([
    rows<Item>(snapshot, 'items'), rows<EquipmentType>(snapshot, 'equipmentItemTypes'),
    rows<State>(snapshot, 'states'), rows<Recipe>(snapshot, 'recipes'),
  ]);
  const catalog = new Map(equipment.map(item => [item.id, item]));
  for (const { definition, title, description } of jobItems) {
    if (!catalog.has(definition.id)) {
      catalog.set(definition.id, {
        id: definition.id, level: definition.level, name: title, description,
        baseParameters: { itemTypeId: definition.itemTypeId, rarity: definition.rarity },
        gfxId: definition.graphicParameters?.gfxId ?? null,
      });
    }
  }
  const items = [...catalog.values()].sort((a, b) => a.id - b.id);
  const itemsById = new Set(items.map(item => item.id));
  const typesById = new Map(types.map(type => [type.id, type]));
  const craftable = new Set<number>();
  const missingResults: { recipeId: number; itemId: number }[] = [];
  const recipeRows = recipes.map(recipe => {
    if (recipe.results.length !== 1) {
      throw new Error(`Receta ${recipe.id}: se esperaba un único resultado`);
    }
    const { productedItemId, productedItemQuantity } = recipe.results[0];
    if (!Number.isSafeInteger(productedItemId) || !Number.isSafeInteger(productedItemQuantity) || productedItemQuantity < 1) {
      throw new Error(`Receta ${recipe.id}: resultado inválido`);
    }
    const knownResult = itemsById.has(productedItemId);
    if (knownResult) craftable.add(productedItemId);
    else missingResults.push({ recipeId: recipe.id, itemId: productedItemId });
    return {
      id: recipe.id, result_item_id: knownResult ? productedItemId : null, job_id: recipe.categoryId,
      job_level: recipe.level, result_quantity: productedItemQuantity, ingredients: recipe.ingredients,
    };
  });
  const itemRows = items.map(item => {
    const type = typesById.get(item.baseParameters.itemTypeId);
    return {
      id: item.id, version, name: item.name, description: item.description, level: item.level,
      rarity: item.baseParameters.rarity, item_type_id: item.baseParameters.itemTypeId,
      slot: type?.equipmentPositions?.[0] ?? null,
      stats: {
        equipEffects: item.equipEffects ?? [], useParameters: item.useParameters, useCriteria: item.useCriteria,
        equipmentPositions: type?.equipmentPositions, equipmentDisabledPositions: type?.equipmentDisabledPositions,
      },
      shards_params: item.shardsParameters, sublimation_params: item.sublimationParameters, gfx_id: item.gfxId,
    };
  });
  const stateRows = states.map(state => ({
    id: state.id, name: state.name, description: state.description, state_type: state.stateType, effects: state.effects ?? {},
  }));

  const quotedVersion = sqlText(version);
  const setup = `INSERT INTO game_versions (version) VALUES (${quotedVersion}) ON CONFLICT (version) DO NOTHING;`;
  const groups: { table: string; columns: Record<string, string>; rows: object[] }[] = [
    { table: 'items', columns: {
    id: 'integer', version: 'varchar(32)', name: 'jsonb', description: 'jsonb', level: 'integer',
    rarity: 'integer', item_type_id: 'integer', slot: 'varchar(32)', stats: 'jsonb',
    shards_params: 'jsonb', sublimation_params: 'jsonb', gfx_id: 'integer',
    }, rows: itemRows },
    { table: 'states', columns: { id: 'integer', name: 'jsonb', description: 'jsonb', state_type: 'varchar(16)', effects: 'jsonb' }, rows: stateRows },
    { table: 'recipes', columns: {
    id: 'integer', result_item_id: 'integer', job_id: 'integer', job_level: 'integer', result_quantity: 'integer', ingredients: 'jsonb',
    }, rows: recipeRows },
  ];
  const activate = `UPDATE items SET acquisition = jsonb_set(coalesce(acquisition, '{}'::jsonb), '{craftable}',
  to_jsonb(id = ANY(ARRAY[${[...craftable].join(',')}]::integer[])))
WHERE version = ${quotedVersion};
UPDATE game_versions SET is_active = false WHERE is_active AND version <> ${quotedVersion};
UPDATE game_versions SET is_active = true WHERE version = ${quotedVersion} AND is_active IS DISTINCT FROM true;`;
  const sql = `BEGIN;
SET LOCAL search_path = public;
SET LOCAL standard_conforming_strings = on;
SELECT pg_advisory_xact_lock(45451001);
${setup}
${groups.map(group => upsert(group.table, group.columns, group.rows)).join('')}
${activate}
COMMIT;
`;
  const batches = groups.flatMap(group => {
    const statements: string[] = [];
    let batch: object[] = [];
    let size = 0;
    for (const row of group.rows) {
      const rowSize = Buffer.byteLength(sqlText(JSON.stringify(row))) + 1;
      if (rowSize > 512_000) throw new Error(`${group.table}: fila demasiado grande para carga por lotes`);
      if (size + rowSize > 512_000) {
        statements.push(upsert(group.table, group.columns, batch));
        batch = [];
        size = 0;
      }
      batch.push(row);
      size += rowSize;
    }
    if (batch.length) statements.push(upsert(group.table, group.columns, batch));
    return statements;
  });
  return { sql, setup, batches, activate, report: {
    version, items: items.length, jobItemsAdded: items.length - equipment.length,
    states: states.length, recipes: recipes.length, missingResults,
  } };
}

async function loadJobItems(root: string, version: string): Promise<JobItem[]> {
  const directory = join(root, 'target', 'ankama-source', version);
  const file = join(directory, 'jobsItems.json');
  try {
    return await rows<JobItem>(directory, 'jobsItems');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const payload = await download(`https://wakfu.cdn.ankama.com/gamedata/${version}/jobsItems.json`);
  if (!Array.isArray(payload) || payload.length === 0) throw new Error('jobsItems.json: catálogo vacío o inválido');
  await mkdir(directory, { recursive: true });
  try {
    await writeFile(file, JSON.stringify(payload), { flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  return payload as JobItem[];
}

if (import.meta.main) {
  try {
    const version = activeVersion(process.argv[2]);
    const root = fileURLToPath(new URL('../', import.meta.url));
    const snapshot = join(root, 'apps', 'web', 'public', 'gamedata', version);
    const { sql, report } = await prepareCatalogLoad(snapshot, await loadJobItems(root, version));
    if (report.version !== version) throw new Error(`El manifiesto contiene ${report.version}, se esperaba ${version}`);
    const destination = join(root, 'target', 'catalog-load', version);
    await mkdir(destination, { recursive: true });
    await writeFile(join(destination, 'catalog.sql'), sql);
    await writeFile(join(destination, 'report.json'), JSON.stringify(report, null, 2));
    console.log(`Carga preparada en ${destination}. Recetas con resultado pendiente: ${report.missingResults.length}.`);
  } catch (error) {
    console.error('No se pudo preparar la carga:', error);
    process.exitCode = 1;
  }
}
