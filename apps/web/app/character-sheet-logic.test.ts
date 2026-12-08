import assert from 'node:assert/strict';
import test from 'node:test';
import { characterSheet } from './character-sheet-logic.ts';


test('an empty sheet is the base character of the level', () => {
  const sheet = characterSheet([], 170);
  assert.equal(sheet.values.hp, 1750);
  assert.equal(sheet.values.ap, 6);
  assert.equal(sheet.values.mp, 3);
  assert.deepEqual(sheet.mastery, [0, 0, 0, 0]);
});

test('pieces add up per element, with random mastery on the strongest and random resistance on the weakest', () => {
  const sheet = characterSheet([
    { ap: 1, mastery_elemental: 100, mastery_fire: 50, res_water: 30, random_masteries: [{ value: 40, elements: 2 }] },
    { hp: 200, mastery_earth: 20, random_resistances: [{ value: 25, elements: 1 }] },
  ], 100, { int_res: 1, int_hp: 5 });
  assert.equal(sheet.values.ap, 7);
  assert.equal(sheet.values.hp, Math.floor(1250 * 1.2));
  assert.deepEqual(sheet.mastery, [190, 100, 160, 100]);
  assert.deepEqual(sheet.resistance, [35, 40, 10, 10]);
  assert.equal(sheet.resistancePercent[1], 8);
});

test('characterSheet clamps characteristic points to what the character level allows', () => {
  const sheet = characterSheet([], 170, { major_ap: 1, major_mp: 1, major_res: 1, major_indirect: 1 });
  assert.equal(sheet.values.ap, 7);
  assert.equal(sheet.values.mp, 4);
  assert.equal(sheet.values.res_elemental, 50);
  assert.equal(sheet.values.damage_indirect, undefined, 'level 170 only has 3 Major points');
});

test('random masteries go to the chosen elements and a random penalty hits the strongest', () => {
  const pieces = [{ random_masteries: [{ value: 40, elements: 2 }] }];
  assert.deepEqual(characterSheet(pieces, 170, {}, [2, 3]).mastery.slice(2), [40, 40]);
  assert.deepEqual(characterSheet(pieces, 170, {}, [2, 3]).mastery.slice(0, 2), [0, 0]);
  const penalty = characterSheet([{ res_fire: 50, res_water: 10, random_resistances: [{ value: -20, elements: 1 }] }], 170);
  assert.deepEqual(penalty.resistance, [30, 10, 0, 0].map((v, i) => v + characterSheet([], 170).resistance[i]));
});
