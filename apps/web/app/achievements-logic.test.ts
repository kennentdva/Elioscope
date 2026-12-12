import assert from 'node:assert/strict';
import test from 'node:test';
import { achievementKey, achievementView, groupLabel, localizeAchievements, normalizeAchievements } from './achievements-logic.ts';

// Rows as the wiki's Cargo API returns them (fictitious names).
const rows = [
  { title: { page: 'Gemlin Friend', name: 'Gemlin Friend', achievementGroup: 'Discovery', achievementSubgroup: 'Astrub', objectives: "Defeat the boss at [[Grandma's House]]", rewards: 'Gemlin\nTitle unlocked: Friend', xp: '3,500', kamas: '' } },
  { title: { page: 'Deep Diver', name: 'Deep Diver', achievementGroup: 'Dungeons II', achievementSubgroup: 'Sufokia', objectives: "''Beat'' [[Abyss|the Abyss]] in 10 turns", rewards: '', xp: '', kamas: '1000' } },
  { title: { page: 'Astrub Walker', name: 'Astrub Walker', achievementGroup: 'Discovery', achievementSubgroup: 'Astrub', objectives: 'Visit every zone', rewards: '', xp: '200', kamas: '' } },
  { title: { name: '' } },
];

test('wiki rows become achievements without markup, and nameless rows are dropped', () => {
  const list = normalizeAchievements(rows);
  assert.equal(list.length, 3);
  assert.deepEqual(list[0].objectives, ["Defeat the boss at Grandma's House"]);
  assert.deepEqual(list[0].rewards, ['Gemlin', 'Title unlocked: Friend']);
  assert.equal(list[0].xp, 3500);
  assert.deepEqual(list[1].objectives, ['Beat the Abyss in 10 turns']);
  assert.equal(list[1].kamas, 1000);
  assert.deepEqual(normalizeAchievements('nope'), []);
});

test('the view shows the chosen group by subgroup, hides done ones and counts progress', () => {
  const list = normalizeAchievements(rows);
  const done = new Set([achievementKey(list[2])]);
  const view = achievementView(list, { groups: ['Discovery'], done });
  assert.deepEqual(view.subgroups.map(entry => entry.subgroup), ['Astrub']);
  assert.deepEqual(view.subgroups[0].achievements.map(entry => entry.name), ['Gemlin Friend'], 'the done one is hidden');
  assert.equal(view.done, 1);
  assert.equal(view.total, 2);
  assert.equal(achievementView(list, { groups: ['Discovery'], done, showDone: true }).count, 2);
  assert.equal(achievementView(list).total, 3, 'no group chosen: all of them');
});

test('a search looks in every group, also in objectives and rewards', () => {
  const list = normalizeAchievements(rows);
  const view = achievementView(list, { groups: ['Discovery'], query: 'abyss' });
  assert.deepEqual(view.subgroups.map(entry => entry.subgroup), ['Mazmorras II · Sufokia']);
  assert.equal(achievementView(list, { query: 'gemlin' }).count, 1);
  assert.equal(groupLabel('Ultimate Bosses'), 'Jefes finales');
  assert.equal(groupLabel('Unknown'), 'Unknown');
});

test('achievements take the Spanish name, description and rewards of the install, and are found by them', () => {
  const [ach] = normalizeAchievements([{ title: { page: 'Taking Flight', name: 'Taking Flight', achievementGroup: 'Discovery', achievementSubgroup: 'Astrub', objectives: 'Fly', rewards: 'Emote Bow' } }]);
  const texts = { quests: { 'taking flight': 'Alzar el vuelo' }, descriptions: { 'taking flight': 'Vuela sobre Astrub.' }, rewards: {}, emotes: { bow: 'Reverencia' } };
  const [local] = localizeAchievements([ach], texts);
  assert.equal(local.local, 'Alzar el vuelo');
  assert.equal(local.description, 'Vuela sobre Astrub.');
  assert.deepEqual(local.localRewards, ['Gesto: Reverencia']);
  assert.equal(achievementView([local], { query: 'alzar' }).count, 1);
  assert.deepEqual(localizeAchievements([ach], null), [ach], 'without an install they stay in English');
});
