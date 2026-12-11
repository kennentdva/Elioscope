import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import type { CatalogIndex } from './builder-data.ts';
import { recommendedSublimations } from './sublimation-recs.ts';

const ALL_WAKFU_CLASS_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 19, 20];

test('recommendedSublimations resolves real standard, epic and relic sublimations for all 19 Wakfu classes', async () => {
  const raw = await readFile(new URL('../public/engine/catalog-index.json', import.meta.url), 'utf8');
  const index = JSON.parse(raw) as CatalogIndex;
  const subs = index.sublimations ?? [];
  assert.ok(subs.length > 100, 'catalog should contain real sublimations');

  assert.equal(ALL_WAKFU_CLASS_IDS.length, 19);

  for (const jobId of ALL_WAKFU_CLASS_IDS) {
    const recs = recommendedSublimations(jobId, undefined, subs);
    assert.ok(recs.standard.length >= 4, `class ${jobId} should have at least 4 standard sublimation recs`);
    assert.ok(recs.epic.length >= 2, `class ${jobId} should have at least 2 epic sublimation recs`);
    assert.ok(recs.relic.length >= 2, `class ${jobId} should have at least 2 relic sublimation recs`);
  }

  // Tymador DPT should highlight Ruina first.
  const tyma = recommendedSublimations(13, ['damage'], subs);
  assert.equal(tyma.standard[0]?.family, 'Ruina');

  // Feca Tank should prioritize defensive sublimations and Pilar/Robusto.
  const feca = recommendedSublimations(1, ['defensive'], subs);
  assert.ok(feca.epic.some(e => e.family === 'Pilar'));
  assert.ok(feca.relic.some(r => r.family === 'Robusto'));
});
