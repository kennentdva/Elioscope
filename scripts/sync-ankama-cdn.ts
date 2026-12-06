import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cdn = 'https://wakfu.cdn.ankama.com/gamedata/';
const output = fileURLToPath(new URL('../apps/web/public/gamedata/', import.meta.url));
const datasets = [
  'items', 'equipmentItemTypes', 'recipes', 'recipeIngredients', 'recipeResults', 'states', 'actions',
] as const;

type Row = Record<string, unknown>;

function object(value: unknown, label: string): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label}: se esperaba un objeto`);
  }
  return value as Row;
}

function integer(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new Error(`${label}: se esperaba un entero`);
  }
  return value;
}

export function activeVersion(config: unknown): string {
  const version = typeof config === 'string' ? config : object(config, 'config').version;
  if (typeof version !== 'string' || !/^\d+(?:\.\d+){1,3}$/.test(version) || version.length > 32) {
    throw new Error('Versión inválida en config.json');
  }
  const [major, minor] = version.split('.').map(Number);
  if (major < 1 || (major === 1 && minor < 94)) {
    throw new Error(`Se requiere Wakfu 1.94 o posterior. Versión activa: ${version}`);
  }
  return version;
}

function normalize(dataset: typeof datasets[number], payload: unknown): Row[] {
  if (!Array.isArray(payload)) throw new Error(`${dataset}: se esperaba un arreglo`);
  const rows = payload.map((entry, index) => {
    const label = `${dataset}[${index}]`;
    const row = object(entry, label);
    const definition = row.definition === undefined ? row : object(row.definition, label);
    const data = dataset === 'items' ? object(definition.item, label) : definition;
    const id = data.id ?? row.id;
    const normalized: Row = { ...definition, ...data };
    if (row.title !== undefined) normalized.name = object(row.title, `${label}.title`);
    if (row.description !== undefined) normalized.description = object(row.description, `${label}.description`);
    if (dataset === 'recipeIngredients' || dataset === 'recipeResults') {
      normalized.recipeId = integer(data.recipeId, `${label}.recipeId`);
    } else {
      normalized.id = integer(id, `${label}.id`);
    }
    if (dataset === 'items') {
      delete normalized.item;
      normalized.gfxId = data.graphicParameters === undefined
        ? null
        : object(data.graphicParameters, `${label}.graphicParameters`).gfxId ?? null;
    }
    return normalized;
  });
  if (dataset === 'recipeIngredients' || dataset === 'recipeResults') {
    return rows.sort((a, b) => Number(a.recipeId) - Number(b.recipeId));
  }
  if (new Set(rows.map(row => row.id)).size !== rows.length) {
    throw new Error(`${dataset}: identificadores duplicados`);
  }
  return rows.sort((a, b) => Number(a.id) - Number(b.id));
}

function groupByRecipe(rows: Row[], recipes: Set<unknown>): Map<unknown, Row[]> {
  const groups = new Map<unknown, Row[]>();
  for (const row of rows) {
    if (!recipes.has(row.recipeId)) throw new Error(`Receta desconocida: ${row.recipeId}`);
    const group = groups.get(row.recipeId) ?? [];
    group.push(row);
    groups.set(row.recipeId, group);
  }
  return groups;
}

export async function syncAnkama(fetchJson: (url: string) => Promise<unknown>, directory: string) {
  const version = activeVersion(await fetchJson(`${cdn}config.json`));
  const snapshot = join(directory, version);
  const manifestPath = join(snapshot, 'manifest.json');
  const manifest = JSON.stringify({ version, datasets });
  async function alreadyPublished() {
    try {
      return await readFile(manifestPath, 'utf8') === manifest;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      return false;
    }
  }

  if (await alreadyPublished()) return version;

  const entries = await Promise.all(datasets.map(async dataset => {
    const data = normalize(dataset, await fetchJson(`${cdn}${version}/${dataset}.json`));
    return [dataset, data] as const;
  }));
  const data = Object.fromEntries(entries) as Record<typeof datasets[number], Row[]>;
  const recipes = new Set(data.recipes.map(row => row.id));
  const ingredients = groupByRecipe(data.recipeIngredients, recipes);
  const results = groupByRecipe(data.recipeResults, recipes);
  data.recipes = data.recipes.map(row => ({
    ...row, ingredients: ingredients.get(row.id) ?? [], results: results.get(row.id) ?? [],
  }));

  await mkdir(directory, { recursive: true });
  const staging = await mkdtemp(join(directory, '.staging-'));
  try {
    for (const dataset of datasets) {
      await writeFile(join(staging, `${dataset}.json`), JSON.stringify(data[dataset]));
    }
    await writeFile(join(staging, 'manifest.json'), manifest);
    try {
      await rename(staging, snapshot);
    } catch (error) {
      if (!(await alreadyPublished())) throw error;
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  return version;
}

export async function download(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000), redirect: 'error' });
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
  return response.json();
}

if (import.meta.main) {
  try {
    const version = await syncAnkama(download, output);
    console.log(`Snapshot ${version} disponible en ${join(output, version)}`);
  } catch (error) {
    console.error('Falló la ingesta de Ankama:', error);
    process.exitCode = 1;
  }
}
