import assert from 'node:assert/strict';
import test from 'node:test';
import type { IndexItem } from './builder-data.ts';
import { defaultForm } from './set-forge-logic.ts';
import { suggestUpgrades, valueForMoney, type UpgradeInput } from './upgrade-logic.ts';

// Made-up pieces: ids, names and stats are fictitious.
const piece = (item_id: number, slot: number, characteristics: IndexItem['characteristics'], extra: Partial<IndexItem> = {}): IndexItem => ({
  item_id, name: `Pieza ${item_id}`, level: 150, rarity: 'ordinary', slot_ids: [slot], blocked_slots: [], stats: {} as IndexItem['stats'], characteristics, ...extra,
});
const items = [
  piece(1, 9, { mastery_elemental: 100 }),          // helmet worn
  piece(2, 9, { mastery_elemental: 180 }),          // better helmet
  piece(3, 9, { mastery_elemental: 400, ap: -1 }),  // big mastery, loses an AP
  piece(4, 10, { mastery_elemental: 50 }),          // cape worn
  piece(5, 10, { mastery_elemental: 90 }, { rarity: 'epic' }),
  piece(6, 6, { mastery_elemental: 60 }, { rarity: 'epic' }), // amulet worn, epic
  piece(7, 9, { mastery_elemental: 900 }, { level: 200 }),    // too high level
];
const input = (over: Partial<UpgradeInput> = {}): UpgradeInput => ({
  level: 160, equipped: { 9: 1, 10: 4, 6: 6 }, items, form: { ...defaultForm, elements: [0], targets: { ...defaultForm.targets, ap: 7 } },
  base: { ap: 7, mp: 3, hp: 1000 }, shardsBySlot: {}, locked: new Set(), excluded: new Set(),
  prices: new Map([[2, 50_000]]), owned: () => false, ...over,
});

test('the best single changes, without breaking the AP goal, the epic rule or the level', () => {
  const changes = suggestUpgrades(input());
  assert.deepEqual(changes.map(change => change.to), [2], 'not 3 (drops AP under the goal), 5 (second epic) nor 7 (level 200)');
  assert.equal(changes[0].delta.mastery, 80);
  assert.equal(changes[0].kamas, 50_000);
});

test('without an AP goal the AP loss is weighed, not forbidden', () => {
  const changes = suggestUpgrades(input({ form: { ...defaultForm, elements: [0], targets: { ...defaultForm.targets, ap: 0 } } }));
  assert.ok(changes.some(change => change.to === 3), '+300 mastery is worth more than 1 AP');
});

test('a locked slot is never touched; owned pieces cost nothing', () => {
  assert.deepEqual(suggestUpgrades(input({ locked: new Set([9]) })), []);
  const [change] = suggestUpgrades(input({ owned: id => id === 2 }));
  assert.equal(change.kamas, 0);
});

test('the shards of the piece that leaves count against the change', () => {
  const shards = { 9: { characteristics: { mastery_elemental: 120 }, count: 4 } };
  assert.deepEqual(suggestUpgrades(input({ shardsBySlot: shards })), [], '+80 from the piece is less than the 120 its shards give');
  const [change] = suggestUpgrades(input({ shardsBySlot: { 9: { characteristics: { mastery_elemental: 30 }, count: 2 } } }));
  assert.equal(change.lostShards, 2);
  assert.equal(change.delta.mastery, 50);
});

test('value for money: owned first, unpriced last', () => {
  assert.equal(valueForMoney({ gain: 10, kamas: 0 }), Number.POSITIVE_INFINITY);
  assert.equal(valueForMoney({ gain: 10, kamas: null }), -1);
  assert.equal(valueForMoney({ gain: 80, kamas: 2_000_000 }), 40);
});
