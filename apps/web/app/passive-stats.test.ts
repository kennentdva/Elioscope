import assert from 'node:assert/strict';
import test from 'node:test';
import { deckPassiveCharacteristics, describePassiveStats, passiveStats } from './passive-stats.ts';
import { planShards } from './enchantments-logic.ts';
import { targetsAtLevel } from './set-forge-logic.ts';

test('Sangre tatuada adds 800 % of the level as HP and conditional passives add nothing', () => {
  assert.deepEqual(passiveStats(5051, 200), { hp: 1600 });
  assert.equal(passiveStats(6949, 200), null);
  assert.equal(describePassiveStats({ hp: 1600, damage_final: -20 }), '+1600 PdV · -20 % daños infligidos');
  assert.deepEqual(deckPassiveCharacteristics([5051, 7005], 100), { hp: 1100, damage_final: -20 });
  assert.equal(deckPassiveCharacteristics([], 100), undefined);
});

test('the shard plan puts the main mastery where it is doubled and spreads resistances', () => {
  const plan = planShards(200, 'mastery_distance');
  const distance = plan.slots.filter(entry => entry.key === 'mastery_distance' && entry.doubled).map(entry => entry.slot).sort();
  assert.deepEqual(distance, [1, 8]);
  for (const key of ['res_fire', 'res_water', 'res_earth', 'res_air']) assert.equal(plan.totals[key], 200, key);
  assert.ok(plan.slots.every(entry => entry.perSocket > 0));
});

test('typical goals are interpolated between the closest levels with public builds', () => {
  const rows = [{ level: 140, ap: 12, mp: 5, range: 1, wp: 7, critical: 34 }, { level: 200, ap: 13, mp: 5, range: 2, wp: 6, critical: 56 }];
  assert.deepEqual(targetsAtLevel(rows, 170), { ap: 13, mp: 5, range: 2, wp: 7, critical: 45, from: 'entre nv. 140 y 200' });
  assert.equal(targetsAtLevel(rows, 100).from, 'de nv. 140');
  assert.equal(targetsAtLevel(rows, 200).from, 'nv. 200');
});
