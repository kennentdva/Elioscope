import assert from 'node:assert/strict';
import test from 'node:test';
import {
  aptitudesFromPoints,
  branchPoints,
  characteristicBonus,
  clampPoints,
  clearBranchPoints,
  samePoints,
  spentPoints,
  stepPoint,
  totalPointsSummary,
  typicalPoints,
  type Points,
} from './characteristics-logic.ts';

test('points per branch follow the level cycle, with Major points at 25, 75, 125, 175 and 225', () => {
  assert.deepEqual(branchPoints(1), { int: 0, str: 0, agi: 0, luck: 0, major: 0 });
  assert.deepEqual(branchPoints(5), { int: 1, str: 1, agi: 1, luck: 1, major: 0 });
  const at245 = branchPoints(245);
  assert.equal(at245.major, 5);
  assert.equal(at245.int + at245.str + at245.agi + at245.luck + at245.major, 244);
});

test('points stay within each line cap and what the branch has', () => {
  const points = clampPoints({ major_ap: 3, major_mp: 1, luck_crit: 50, str_mastery: 999, nonsense: 4 }, 30);
  assert.equal(points.major_ap, 1);
  assert.equal(points.major_mp, undefined, 'level 30 has a single Major point');
  assert.equal(points.luck_crit, branchPoints(30).luck);
  assert.equal(points.str_mastery, branchPoints(30).str);
  assert.equal(points.nonsense, undefined);
  assert.equal(spentPoints(points).major, 1);
});

test('invested points become sheet values and the older four aptitudes', () => {
  const points = { major_range: 1, major_res: 1, int_res: 10, str_melee: 2, agi_both: 3, int_hp: 5 };
  const bonus = characteristicBonus(points);
  assert.equal(bonus.mastery_elemental, 40);
  assert.equal(bonus.res_elemental, 150);
  assert.equal(bonus.mastery_melee, 16);
  assert.equal(bonus.tackle, 12);
  assert.equal(bonus.dodge, 12);
  assert.equal(bonus.hp_percent, 20);
  assert.deepEqual(aptitudesFromPoints(points), { ap: 0, mp: 0, critical: 0, resistance: 150 });
});

test('stepPoint increments, decrements, respects caps and branch budgets, and clearBranchPoints resets one branch', () => {
  let points: Points = {};
  points = stepPoint(points, 170, 'int_res', 15);
  assert.equal(points.int_res, 10, 'int_res caps at 10');
  points = stepPoint(points, 170, 'int_hp', 100);
  assert.equal(points.int_hp, branchPoints(170).int - 10, 'remaining int budget goes to int_hp');
  points = stepPoint(points, 170, 'int_barrier', 1);
  assert.equal(points.int_barrier, undefined, 'cannot spend when int budget is 0');
  points = stepPoint(points, 170, 'int_res', -3);
  assert.equal(points.int_res, 7);
  points = stepPoint(points, 170, 'major_ap', 1);
  const clearedInt = clearBranchPoints(points, 'int');
  assert.equal(clearedInt.int_res, undefined);
  assert.equal(clearedInt.int_hp, undefined);
  assert.equal(clearedInt.major_ap, 1);
});

test('typicalPoints spends all available points at level 170 and puts AP, MP and resistance in Major for tanks', () => {
  const tank = typicalPoints(170, { role: 'defensive', reach: 'melee' });
  assert.equal(tank.major_ap, 1);
  assert.equal(tank.major_mp, 1);
  assert.equal(tank.major_res, 1);
  assert.equal(tank.int_res, 10);
  assert.equal(tank.luck_block, 20);
  assert.deepEqual(totalPointsSummary(tank, 170), { spent: 169, total: 169 });

  const distDmg = typicalPoints(170, { role: 'damage', reach: 'distance', extras: ['mastery_critical'] });
  assert.equal(distDmg.major_ap, 1);
  assert.equal(distDmg.major_mp, 1);
  assert.equal(distDmg.major_range, 1);
  assert.equal(distDmg.str_distance, 20);
  assert.equal(distDmg.luck_crit, 20);
  assert.deepEqual(totalPointsSummary(distDmg, 170), { spent: 169, total: 169 });
  assert.equal(samePoints(tank, { ...tank }), true);
  assert.equal(samePoints(tank, distDmg), false);
});
