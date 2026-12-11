import assert from 'node:assert/strict';
import test from 'node:test';
import { buildShareUrl, encodeBuild, extractBuildCodeFromHash } from './build-code.ts';
import { characterSheet } from './character-sheet-logic.ts';
import { buildShoppingList, compareBuildSheets, formatShoppingListText } from './shopping-list-logic.ts';

test('buildShareUrl and extractBuildCodeFromHash round-trip a valid build link and reject garbage', () => {
  const code = encodeBuild({
    job: 13,
    roles: ['dmg_distance'],
    level: 170,
    pieces: { 9: 25946, 1: 26054 },
    points: {},
    enchantments: {},
  });
  const url = buildShareUrl(code, 'https://kennentdva.github.io/Elioscope/');
  assert.ok(url.startsWith('https://kennentdva.github.io/Elioscope/#build=e1.'));
  const hash = url.slice(url.indexOf('#'));
  assert.equal(extractBuildCodeFromHash(hash), code);
  assert.equal(extractBuildCodeFromHash('#build=invalid'), null);
  assert.equal(extractBuildCodeFromHash('#other=1'), null);
});

test('buildShoppingList counts only missing pieces (respecting duplicate rings), total kamas and shards', () => {
  const equipped = { 9: 100, 3: 200, 4: 200, 5: 300 };
  const inventory = { 200: 1 }; // Own 1 of the 2 identical rings -> 1 still missing
  const prices: Record<number, number> = { 100: 15000, 200: 9000 };
  const enchantments = {
    9: { sockets: [{ color: 1 as const, shard: 27097, level: 5 }] }, // 1+2+4+8+16 = 31 shards
  };
  const summary = buildShoppingList(
    equipped,
    inventory,
    id => prices[id] ?? null,
    enchantments,
    () => ({ level: 170 }),
  );
  assert.equal(summary.ownedCount, 1);
  assert.equal(summary.missing.length, 3);
  assert.equal(summary.totalKamas, 24000);
  assert.equal(summary.unpricedCount, 1);
  assert.equal(summary.totalShards, 31);

  const text = formatShoppingListText('Tyma 170', summary, id => `Pieza ${id}`);
  assert.ok(text.includes('Pieza 100'));
  assert.ok(text.includes('sin precio'));
  assert.ok(text.includes('Esquirlas del set: 31'));
});

test('compareBuildSheets computes exact stat and cost deltas between two builds', () => {
  const a = characterSheet([{ ap: 1, mastery_elemental: 200, res_elemental: 40, hp: 400 }], 170);
  const b = characterSheet([{ ap: 2, mastery_elemental: 320, res_elemental: 50, hp: 600 }], 170);
  const rows = compareBuildSheets(a, b, 50000, 35000);
  const ap = rows.find(r => r.key === 'ap')!;
  const mastery = rows.find(r => r.key === 'mastery')!;
  const kamas = rows.find(r => r.key === 'kamas')!;
  assert.equal(ap.delta, 1);
  assert.equal(mastery.delta, 120);
  assert.equal(kamas.delta, -15000);
  assert.equal(kamas.lowerIsBetter, true);
});
