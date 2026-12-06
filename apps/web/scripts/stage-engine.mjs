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
  const [manifest, items, types, actions] = await Promise.all([
    readJson('manifest'),
    readJson('items'),
    readJson('equipmentItemTypes'),
    readJson('actions'),
  ]);
  const version = activeVersion(manifest);
  const preview = prepareSolverCatalog(version, items, types, actions);
  const graphics = new Map(items.map(item => [item.id, item.gfxId]));
  const reviewable = preview.equipment
    .filter(item => item.reasons.length === 1 && item.reasons[0] === 'conditions_unverified')
    .map(item => ({
      item_id: item.item_id,
      gfx_id: graphics.get(item.item_id),
      name: item.name.es ?? item.name.en ?? item.name.fr ?? `Objeto ${item.item_id}`,
      level: item.level,
      rarity: item.rarity,
      slot_ids: item.slot_ids,
      blocked_slots: item.blocked_slots,
      stats: item.stats,
    }))
    .sort((a, b) => b.level - a.level || a.name.localeCompare(b.name, 'es'));
  await writeFile(
    new URL('catalog-index.json', to),
    JSON.stringify({ version, items: reviewable }),
    'utf8',
  );
}
