import assert from 'node:assert/strict';
import test from 'node:test';
import {
  aptitudesFromPoints,
  branchPoints,
  characteristicBonus,
  clampPoints,
  characteristicHelp,
  characteristicLines,
  clearBranchPoints,
  decodeGameCode,
  encodeGameCode,
  fitGameCode,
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
  assert.equal(at245.int + at245.str + at245.agi + at245.luck + at245.major, 249);
});

// Belicron, level 171, game window 2026-12-08: every branch at «Restantes: 0».
test('Major points come on top of the cycle, as the game window shows at level 171', () => {
  assert.deepEqual(branchPoints(171), { int: 43, str: 43, agi: 42, luck: 42, major: 3 });
});

test('reads the game characteristics code from two real screenshots', () => {
  assert.deepEqual(decodeGameCode('16:10-1:33-2:1-3:1-35:1-19:32-20:10-23:43-9:20-11:22'), {
    int_res: 10, int_hp: 33, major_ap: 1, major_mp: 1, major_res: 1, agi_dodge: 32, agi_init: 10, str_mastery: 43, luck_crit: 20, luck_crit_mastery: 22,
  });
  assert.deepEqual(decodeGameCode(' 1:42-2:1-35:1-3:1-4:1-9:20-11:34-16:10-17:3-19:51-20:4-23:15-30:40 '), {
    int_hp: 42, major_ap: 1, major_res: 1, major_mp: 1, major_range: 1, luck_crit: 20, luck_crit_mastery: 34, int_res: 10,
    int_barrier: 3, agi_dodge: 51, agi_init: 4, str_mastery: 15, str_distance: 40,
  });
  const belicron = decodeGameCode('16:10-1:33-2:1-3:1-35:1-19:32-20:10-23:43-9:20-11:22');
  assert.deepEqual(totalPointsSummary(belicron, 171), { spent: 173, total: 173 });
});

test('writes a code the game format accepts and reads back', () => {
  const points = { int_res: 10, int_hp: 33, major_ap: 1, agi_dodge: 32, luck_crit: 20 };
  const code = encodeGameCode(points);
  assert.match(code, /^\d+:\d+(-\d+:\d+)*$/);
  assert.deepEqual(decodeGameCode(code), points);
  assert.equal(encodeGameCode({}), '');
});

test('rejects codes that are not characteristic codes', () => {
  assert.throws(() => decodeGameCode('e1.abc'), /código de características/);
  assert.throws(() => decodeGameCode('7:1'), /7/);
  assert.throws(() => decodeGameCode('1:2-1:3'), /repetid/);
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
  assert.deepEqual(totalPointsSummary(tank, 170), { spent: 172, total: 172 });

  const distDmg = typicalPoints(170, { role: 'damage', reach: 'distance', extras: ['mastery_critical'] });
  assert.equal(distDmg.major_ap, 1);
  assert.equal(distDmg.major_mp, 1);
  assert.equal(distDmg.major_range, 1);
  assert.equal(distDmg.str_distance, 20);
  assert.equal(distDmg.luck_crit, 20);
  assert.deepEqual(totalPointsSummary(distDmg, 170), { spent: 172, total: 172 });
  assert.equal(samePoints(tank, { ...tank }), true);
  assert.equal(samePoints(tank, distDmg), false);
});

test('every characteristic has a game code id and a hover description', () => {
  for (const line of characteristicLines) {
    assert.ok(characteristicHelp[line.id]?.length > 20, `${line.id} needs a description`);
    assert.deepEqual(decodeGameCode(encodeGameCode({ [line.id]: 1 })), { [line.id]: 1 }, `${line.id} needs a code id`);
  }
});

test('a code for a higher level applies what fits and lists what was left out', () => {
  // Belicron's level 171 code on a level 170 set: Fuerza has 43 points in the code, 42 at 170.
  const fit = fitGameCode(decodeGameCode('16:10-1:33-2:1-3:1-35:1-19:32-20:10-23:43-9:20-11:22'), 170);
  assert.equal(fit.points.str_mastery, 42);
  assert.equal(fit.points.int_hp, 33);
  assert.deepEqual(fit.dropped, [{ id: 'str_mastery', label: 'Dominio elemental', lost: 1 }]);
  assert.equal(fit.left, 0);
});

test('a code for a lower level applies everything and says how many points are left', () => {
  const fit = fitGameCode({ int_res: 10, major_ap: 1 }, 171);
  assert.deepEqual(fit.points, { int_res: 10, major_ap: 1 });
  assert.deepEqual(fit.dropped, []);
  assert.equal(fit.left, 173 - 11);
});
