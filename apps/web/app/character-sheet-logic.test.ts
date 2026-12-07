import assert from 'node:assert/strict';
import test from 'node:test';
import { characterSheet } from './character-sheet-logic.ts';

const none = { ap: 0, mp: 0, critical: 0, resistance: 0 };

test('an empty sheet is the base character of the level', () => {
  const sheet = characterSheet([], 170, none);
  assert.equal(sheet.values.hp, 1750);
  assert.equal(sheet.values.ap, 6);
  assert.equal(sheet.values.mp, 3);
  assert.deepEqual(sheet.mastery, [0, 0, 0, 0]);
});

test('pieces add up per element, with random mastery on the strongest and random resistance on the weakest', () => {
  const sheet = characterSheet([
    { ap: 1, mastery_elemental: 100, mastery_fire: 50, res_water: 30, random_masteries: [{ value: 40, elements: 2 }] },
    { hp: 200, mastery_earth: 20, random_resistances: [{ value: 25, elements: 1 }] },
  ], 100, { ...none, resistance: 10 });
  assert.equal(sheet.values.ap, 7);
  assert.equal(sheet.values.hp, 1250);
  assert.deepEqual(sheet.mastery, [190, 100, 160, 100]);
  assert.deepEqual(sheet.resistance, [35, 40, 10, 10]);
  assert.equal(sheet.resistancePercent[1], 8);
});
