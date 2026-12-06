import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { activeVersion, syncAnkama } from './sync-ankama-cdn.ts';

test('acepta solo versiones válidas de Wakfu 1.94 en adelante', () => {
  assert.equal(activeVersion({ version: '1.94.3.65' }), '1.94.3.65');
  assert.equal(activeVersion('2.0'), '2.0');
  assert.throws(() => activeVersion('../1.94'), /inválida/);
  assert.throws(() => activeVersion('1.93.9'), /1.94 o posterior/);
});

test('publica el snapshot completo, enlaza recetas y conserva la versión ante un reintento', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'elioscope-cdn-'));
  const samples: Record<string, unknown> = {
    'config.json': { version: '1.94.3.65' },
    'items.json': [{ definition: { item: { id: 3, graphicParameters: { gfxId: 4 } }, equipEffects: [] }, title: { es: 'Objeto' } }],
    'recipes.json': [{ id: 7 }],
    'recipeIngredients.json': [{ recipeId: 7, itemId: 2, quantity: 3 }],
    'recipeResults.json': [{ recipeId: 7, itemId: 3, quantity: 1 }],
    'equipmentItemTypes.json': [{ id: 2, equipmentPositions: ['FIRST_WEAPON'] }],
    'states.json': [{ definition: { id: 9 }, title: { es: 'Estado' } }],
    'actions.json': [{ definition: { id: 10 } }],
  };
  try {
    await assert.rejects(syncAnkama(async url => {
      const name = basename(new URL(url).pathname);
      return name === 'actions.json' ? null : samples[name];
    }, directory), /actions/);
    const version = '1.94.3.65';
    await assert.rejects(readFile(join(directory, version, 'manifest.json')), { code: 'ENOENT' });

    assert.equal(await syncAnkama(async url => samples[basename(new URL(url).pathname)], directory), version);
    const [recipe] = JSON.parse(await readFile(join(directory, version, 'recipes.json'), 'utf8'));
    assert.deepEqual(recipe.ingredients, samples['recipeIngredients.json']);
    assert.deepEqual(recipe.results, samples['recipeResults.json']);
    const [item] = JSON.parse(await readFile(join(directory, version, 'items.json'), 'utf8'));
    assert.deepEqual(item.name, { es: 'Objeto' });
    assert.equal(item.gfxId, 4);
    assert.deepEqual(item.equipEffects, []);
    assert.equal(await syncAnkama(async url => {
      assert.ok(url.endsWith('/config.json'));
      return samples['config.json'];
    }, directory), version);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
