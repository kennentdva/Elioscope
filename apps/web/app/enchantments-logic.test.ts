import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import type { CatalogIndex } from './builder-data.ts';
import {
  compatibleSpecialSublimations,
  compatibleSublimations,
  enchantmentCharacteristics,
  enchantmentSummaryBonus,
  enchantmentWarnings,
  isSocketableSlot,
  matchesSocketPattern,
  maxShardLevel,
  normalizeEnchantments,
  setEnchantmentCharacteristics,
  shardCumulativeCost,
  shardFitsSocket,
  shardValue,
} from './enchantments-logic.ts';

test('maxShardLevel and cumulative shard costs follow Wakfu 1.94 brackets', () => {
  assert.equal(maxShardLevel(0), 0);
  assert.equal(maxShardLevel(20), 1);
  assert.equal(maxShardLevel(36), 2);
  assert.equal(maxShardLevel(140), 7);
  assert.equal(maxShardLevel(170), 8);
  assert.equal(maxShardLevel(171), 9);
  assert.equal(maxShardLevel(200), 10);
  assert.equal(maxShardLevel(230), 11);

  assert.equal(shardCumulativeCost(1), 1);
  assert.equal(shardCumulativeCost(8), 319);
  assert.equal(shardCumulativeCost(9), 895);
  assert.equal(shardCumulativeCost(10), 3199);
  assert.equal(shardCumulativeCost(11), 12415);
});

test('shardValue matches the three official scaling curves and doubles on matching equipment slots', () => {
  // 27094 Dominio elemental (blue, doubled on Coraza 10 and Capa 7): 1,2,3,4,5,7,10,13,16,20,22
  const elemByLv = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(lv => shardValue(27094, lv, 9));
  assert.deepEqual(elemByLv, [1, 2, 3, 4, 5, 7, 10, 13, 16, 20, 22]);
  assert.equal(shardValue(27094, 8, 10), 26, 'doubled on Breastplate (slot 10)');
  assert.equal(shardValue(27094, 11, 7), 44, 'doubled on Cloak (slot 7)');

  // 27097 Dominio de melé (red, doubled on Casco 9 and Capa 7)
  assert.equal(shardValue(27097, 8, 10), 19);
  assert.equal(shardValue(27097, 8, 9), 38, 'doubled on Helmet (slot 9)');
  assert.equal(shardValue(27097, 10, 10), 30);
  assert.equal(shardValue(27097, 11, 10), 33);

  // 27105 Resistencia al fuego (green, doubled on Coraza 10 and Cinturón 8)
  assert.equal(shardValue(27105, 8, 9), 20);
  assert.equal(shardValue(27105, 8, 8), 40, 'doubled on Belt (slot 8)');
  assert.equal(shardValue(27105, 11, 9), 27);
  assert.equal(shardValue(27105, 11, 10), 54);

  // 27109 Vida (blue, doubled on Arma principal 1 and Casco 9)
  assert.equal(shardValue(27109, 8, 10), 52);
  assert.equal(shardValue(27109, 8, 9), 104);
  assert.equal(shardValue(27109, 11, 1), 176);
});

test('socket colors, piece level clamping and non-socketable slots are enforced', () => {
  assert.equal(isSocketableSlot(9), true);
  assert.equal(isSocketableSlot(2), false, 'second hand has no shard sockets');
  assert.equal(isSocketableSlot(12), false, 'emblem/accessory has no shard sockets');
  assert.equal(isSocketableSlot(9, true), false, 'no_shards items cannot hold sockets');

  assert.equal(shardFitsSocket(27097, 1), true);
  assert.equal(shardFitsSocket(27097, 2), false);
  assert.equal(shardFitsSocket(27097, 4), true, 'white socket accepts any shard');

  // Level 170 Helmet (slot 9) caps shard level at 8 even if socket asks for 11
  const chars = enchantmentCharacteristics(9, { level: 170 }, {
    sockets: [
      { color: 1, shard: 27097, level: 11 }, // Melee Mastery lv 8 doubled on Helmet = 38
      { color: 4, shard: 27109, level: 8 },  // HP lv 8 doubled on Helmet = 104
      { color: 2, shard: 27105, level: 8 },  // Fire Res lv 8 = 20
    ],
  });
  assert.deepEqual(chars, { mastery_melee: 38, hp: 104, res_fire: 20 });

  const summary = enchantmentSummaryBonus([chars]);
  assert.deepEqual(summary, { mastery: 38, resistance: 5, hp: 104, critical: 0 });
});

test('sublimation color order, white wildcards, epic/relic runes and stack limits validate against real 1.94 data', async () => {
  const index: CatalogIndex = JSON.parse(await readFile(new URL('../public/engine/catalog-index.json', import.meta.url), 'utf8'));
  const subs = index.sublimations ?? [];
  assert.ok(subs.length > 400, 'staged catalog includes official sublimations');

  // Pattern [1, 2, 3] (Red, Green, Blue)
  assert.equal(matchesSocketPattern([{ color: 1 }, { color: 2 }, { color: 3 }], [1, 2, 3]), true);
  assert.equal(matchesSocketPattern([{ color: 1 }, { color: 3 }, { color: 2 }], [1, 2, 3]), false, 'order matters');
  assert.equal(matchesSocketPattern([{ color: 2 }, { color: 1 }, { color: 4 }, { color: 3 }], [1, 2, 3]), true, 'slots 2-4 with white wildcard');

  const matching = compatibleSublimations([{ color: 1 }, { color: 1 }, { color: 1 }], subs);
  const ruina2 = matching.find(s => s.id === 27111);
  assert.ok(ruina2, 'Ruina II matches [1, 1, 1]');
  assert.equal(ruina2.max_stack, 6);

  const epicSubs = compatibleSpecialSublimations('epic', subs);
  const inflexibilidad = epicSubs.find(s => s.id === 24130);
  assert.ok(inflexibilidad, 'Inflexibilidad is available on Epic gear');
  assert.equal(compatibleSpecialSublimations('ordinary', subs).length, 0);

  // Validate warnings: 4 copies of Ruina II (4 * 2 = 8 > max_stack 6), broken pattern, and 2 epic runes
  const fakeItems = new Map([
    [1001, { level: 170, name: 'Casco A', rarity: 'epic' as const }],
    [1002, { level: 170, name: 'Capa B', rarity: 'ordinary' as const }],
    [1003, { level: 170, name: 'Coraza C', rarity: 'ordinary' as const }],
    [1004, { level: 170, name: 'Botas D', rarity: 'epic' as const }],
  ]);
  const equipped = { 9: 1001, 7: 1002, 10: 1003, 5: 1004 };
  const enchantments = normalizeEnchantments({
    9: { sockets: [{ color: 1 }, { color: 1 }, { color: 1 }], sublimation: 27111, specialSublimation: 24130 },
    7: { sockets: [{ color: 1 }, { color: 1 }, { color: 1 }], sublimation: 27111 },
    10: { sockets: [{ color: 1 }, { color: 1 }, { color: 1 }], sublimation: 27111 },
    5: { sockets: [{ color: 2 }, { color: 2 }, { color: 2 }], sublimation: 27111, specialSublimation: 24131 },
  });
  const warnings = enchantmentWarnings(equipped, enchantments, subs, id => fakeItems.get(id));
  assert.ok(warnings.some(w => /patrón|colores/i.test(w)), 'warns when sockets do not match the sublimation pattern');
  assert.ok(warnings.some(w => /acumula|máximo/i.test(w)), 'warns when sublimation exceeds max stack or 2-scroll limit');
  assert.ok(warnings.some(w => /épica/i.test(w)), 'warns when more than 1 epic sublimation is equipped');

  const setChars = setEnchantmentCharacteristics(
    { 9: 1001 },
    { 9: { sockets: [{ color: 3, shard: 27109, level: 8 }] } },
    id => fakeItems.get(id),
  );
  assert.deepEqual(setChars, [{ hp: 104 }]);
});
