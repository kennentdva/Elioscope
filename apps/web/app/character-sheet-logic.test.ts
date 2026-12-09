import assert from 'node:assert/strict';
import test from 'node:test';
import { characterSheet, effectiveHp, masteryScenarios, signedAmount } from './character-sheet-logic.ts';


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

test('sources add up to the sheet and effective HP matches the engine formula', () => {
  const sheet = characterSheet([{ hp: 100, res_elemental: 100, block: 20 }], 170, { major_ap: 1 });
  for (const key of ['ap', 'hp', 'res_elemental']) {
    const { base, points, gear } = sheet.sources;
    assert.equal((base[key] ?? 0) + (points[key] ?? 0) + (gear[key] ?? 0), sheet.values[key] ?? 0, key);
  }
  assert.equal(sheet.sources.gear.hp, 100);
  // formulas.rs: total_hp / ((100 - res) / 100 * (1 - 0.2 * block)).
  assert.equal(effectiveHp(1000, 20, 0), 1250);
  assert.ok(Math.abs(effectiveHp(1000, 20, 100) - 1000 / (0.8 * 0.8)) < 1e-9);
  assert.equal(effectiveHp(1000, 95, 0), 10000, 'resistance caps at 90 %');
  assert.equal(sheet.effectiveHp, effectiveHp(sheet.values.hp, Math.min(...sheet.resistancePercent), 20));
});

test('a mastery a piece lowers reads as a minus, not "+-"', () => {
  assert.equal(signedAmount(320), '+320');
  assert.equal(signedAmount(-120), '−120');
  assert.equal(signedAmount(0), '0');
});

test('each situational mastery adds to the best element plus the best of melee or distance', () => {
  // Real numbers from the player's sheet (2026-12-09).
  const rows = masteryScenarios({ mastery: [1377, 900], values: { mastery_melee: 320, mastery_distance: 284, mastery_critical: 122, mastery_rear: -120, mastery_berserk: 0 } } as never);
  assert.deepEqual(rows.map(row => row.total), [1377, 1697, 1661, 1819, 1577, 1697]);
});
