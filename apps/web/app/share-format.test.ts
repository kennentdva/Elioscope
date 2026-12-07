import assert from 'node:assert/strict';
import test from 'node:test';
import type { DungeonEntry } from './builder-data.ts';
import { decodeFight, decodeSet, encodeFight, encodeSet, fightFromEntry } from './share-format.ts';

const set = { job: 4, roles: ['tank', 'dmg_melee'] as const, level: 219, source: 'm' as const, pieces: { 5: 27817, 1: 28228, 2: 28221, 9: 28097 }, elements: [2, 0] };

test('a set travels as one short line and comes back the same', () => {
  const line = encodeSet({ ...set, roles: [...set.roles] });
  assert.equal(line, 's1|4|mt|219|m|1:28228,2:28221,5:27817,9:28097|02');
  assert.deepEqual(decodeSet(line), { ...set, roles: ['dmg_melee', 'tank'], elements: [0, 2] });
});

test('lines that are not exactly the format are rejected', () => {
  for (const bad of [
    's1|4|m|219|m|1:28228,2:28221,5:27817|02', // fewer than 4 pieces
    's1|4|x|219|m|1:1,2:2,5:3,9:4|0', // unknown role
    's1|4|m|219|m|1:1,1:2,5:3,9:4|0', // same slot twice
    's1|4|m|219|m|99:1,2:2,5:3,9:4|0', // unknown slot
    's1|4|m|219|z|1:1,2:2,5:3,9:4|0', // unknown source
    's1|4|m|219|m|1:1,2:2,5:3,9:4|0|extra',
    's2|4|m|219|m|1:1,2:2,5:3,9:4|0',
    `s1|4|m|219|m|${'1:1,'.repeat(200)}9:4|0`,
  ]) assert.equal(decodeSet(bad), null, bad);
});

test('a group fight is shared as classes and damage/healing shares, never names', () => {
  const entry = {
    id: 'a', occurred_at: 1, dungeon: 'Guarida del Kwakwa', stasis: 5, seen_stasis: 7, duration_min: 13.6, outcome: 'victory',
    kamas_loot: 0, notes: '', source: 'auto', in_dungeon: true,
    allies: [
      { name: 'Lordz Yuca', damage: 6000, healing: 200, classIcon: 'https://vertylo.github.io/wakassets/breedsIcons/4.png' },
      { name: 'Kensra', damage: 500, healing: 800, classIcon: 'https://vertylo.github.io/wakassets/breedsIcons/7.png' },
      { name: 'Otro', damage: 3500, healing: 0, classIcon: 'https://vertylo.github.io/wakassets/breedsIcons/1.png' },
    ],
  } as DungeonEntry;
  const fight = fightFromEntry(entry, 219)!;
  const line = encodeFight(fight);
  assert.equal(line, 'f1|219|7|1|14|Guarida del Kwakwa|1:35:0,4:60:20,7:5:80');
  assert.ok(!/Lordz|Kensra|Otro/.test(line));
  assert.deepEqual(decodeFight(line), fight);
  assert.equal(fightFromEntry({ ...entry, allies: [entry.allies![0]] }, 219), null, 'alone: nothing to learn');
  assert.equal(fightFromEntry({ ...entry, allies: [...entry.allies!, { ...entry.allies![0], classIcon: null }] }, 219), null);
  assert.equal(decodeFight('f1|219|7|1|14|Kwak|wa|4:60:20,7:5:80'), null);
});

test('every line the app makes passes the format check of the database', async () => {
  const { readFile } = await import('node:fs/promises');
  const sql = await readFile(new URL('../../../supabase/migrations/002_community.sql', import.meta.url), 'utf8');
  const [setRule, fightRule] = [...sql.matchAll(/line ~ '([^']+)'/g)].map(match => new RegExp(match[1]));
  const line = encodeSet({ job: 18, roles: ['dmg_melee', 'dmg_distance', 'tank', 'support', 'heal', 'placement'], level: 245, source: 'r',
    pieces: Object.fromEntries(Array.from({ length: 15 }, (_, n) => [n + 1, 1_000_000 + n])), elements: [0, 1, 2, 3] });
  assert.ok(setRule.test(line), line);
  assert.ok(setRule.test('s1|4|m|20|m|1:1,2:2,5:3,9:4|'));
  assert.ok(!setRule.test('s1|4|m|20|m|1:1,2:2,5:3|0'));
  const fight = encodeFight({ level: 245, stasis: 10, won: false, minutes: 600, dungeon: 'Mazmorra de los Jalatós Reales del Castillo', party: [1, 2, 3, 4, 5, 6].map(job => ({ job, damage: 100, healing: 0 })) });
  assert.ok(fightRule.test(fight), fight);
  assert.ok(fightRule.test('f1|20|0|1|3||4:100:0,7:0:100'), 'no dungeon name');
  assert.ok(!fightRule.test('f1|20|0|1|3||4:100:0'), 'alone');
});
