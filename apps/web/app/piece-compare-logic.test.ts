import assert from 'node:assert/strict';
import test from 'node:test';
import { characterSheet } from './character-sheet-logic.ts';
import { combinedMasterySum, comparePieceAgainstCurrent, inferBuildMasteries, pieceMasteryTotal, pieceOffensiveMastery, pieceResistanceTotal } from './piece-compare-logic.ts';
import { doubleShardsForSlot } from './enchantments-logic.ts';

test('doubleShardsForSlot lists exact x2 shards for belt and empty for non-socketable slots', () => {
  // Belt (slot 5): Earth res (Red) + Rear mastery (Green).
  assert.deepEqual(
    doubleShardsForSlot(5).map(s => [s.color, s.key]),
    [[1, 'res_earth'], [2, 'mastery_rear']],
  );
  // Pet (13), Mount (15), Emblem (12), Accessory (14) cannot hold shards.
  for (const slot of [12, 13, 14, 15]) {
    assert.deepEqual(doubleShardsForSlot(slot), []);
  }
});

test('inferBuildMasteries picks elemental + dominant/hybrid secondary masteries from the sheet', () => {
  const meleeCrit = characterSheet([{ mastery_elemental: 300, mastery_melee: 220, mastery_critical: 110 }], 170);
  assert.deepEqual(inferBuildMasteries(meleeCrit), ['elemental', 'melee', 'critical']);
  const hybrid = characterSheet([{ mastery_elemental: 200, mastery_melee: 180, mastery_distance: 210 }], 170);
  assert.deepEqual(inferBuildMasteries(hybrid), ['elemental', 'melee', 'distance']);
});

test('pieceMasteryTotal sums elemental + melee on a helmet (65 + 88 = 153)', () => {
  const sum = pieceMasteryTotal({ mastery_elemental: 65, mastery_melee: 88, hp: 304 });
  assert.deepEqual(sum, { total: 153, parts: ['65 elem.', '88 melé'] });
  assert.equal(pieceMasteryTotal({ mastery_elemental: 65 }), null);
});

test('pieceOffensiveMastery totals all offensive masteries including random elements', () => {
  assert.equal(pieceOffensiveMastery({ mastery_elemental: 65, mastery_melee: 88, mastery_critical: 40 }), 193);
  assert.equal(pieceOffensiveMastery({ random_masteries: [{ elements: 2, value: 90 }], mastery_distance: 60 }), 150);
  assert.equal(pieceOffensiveMastery(undefined), 0);
});

test('combinedMasterySum adds melee + elemental + random masteries cleanly (100 + 100 = 200)', () => {
  const chars = {
    mastery_melee: 100,
    mastery_elemental: 60,
    random_masteries: [{ elements: 2, value: 40 }],
    mastery_distance: 80,
  };
  assert.equal(combinedMasterySum(chars, ['melee', 'elemental']), 200);
  assert.equal(combinedMasterySum(chars, ['distance', 'elemental']), 180);
  assert.equal(combinedMasterySum(chars, ['melee']), 100);
  assert.equal(combinedMasterySum(undefined, ['melee', 'elemental']), 0);
});

test('comparePieceAgainstCurrent gives better, worse and trade verdicts accurately', () => {
  const base = characterSheet([{ mastery_elemental: 100, mastery_melee: 50, ap: 1, res_elemental: 40 }], 170);
  const upgrade = characterSheet([{ mastery_elemental: 150, mastery_melee: 100, ap: 1, res_elemental: 50 }], 170);
  const downgrade = characterSheet([{ mastery_elemental: 60, mastery_melee: 20, ap: 1, res_elemental: 30 }], 170);
  const trade = characterSheet([{ mastery_elemental: 220, mastery_melee: 100, ap: 0, res_elemental: 40 }], 170);

  const good = comparePieceAgainstCurrent(
    base,
    upgrade,
    { mastery_elemental: 150, mastery_melee: 100 },
    { mastery_elemental: 100, mastery_melee: 50 },
    ['elemental', 'melee'],
  );
  assert.equal(good.verdict, 'better');
  assert.equal(good.diff.mastery, 100);

  const bad = comparePieceAgainstCurrent(
    base,
    downgrade,
    { mastery_elemental: 60, mastery_melee: 20 },
    { mastery_elemental: 100, mastery_melee: 50 },
    ['elemental', 'melee'],
  );
  assert.equal(bad.verdict, 'worse');
  assert.equal(bad.diff.mastery, -70);

  const mixed = comparePieceAgainstCurrent(
    base,
    trade,
    { mastery_elemental: 220, mastery_melee: 100 },
    { mastery_elemental: 100, mastery_melee: 50 },
    ['elemental', 'melee'],
  );
  assert.equal(mixed.verdict, 'trade');
  assert.equal(mixed.diff.ap, -1);
  assert.equal(mixed.diff.mastery, 170);
});

test('a piece\'s resistance total adds the four elements, as the character sheet does', () => {
  assert.equal(pieceResistanceTotal({ res_elemental: 40, res_fire: 10, random_resistances: [{ value: 30, elements: 2 }] }), 40 * 4 + 10 + 30 * 2);
  assert.equal(pieceResistanceTotal({ res_critical: 50, res_rear: 20 }), 0, 'critical and rear resistance are not elemental');
  assert.equal(pieceResistanceTotal({ res_elemental: -20 }), -80, 'a malus counts against');
  assert.equal(pieceResistanceTotal(undefined), 0);
});
