import assert from 'node:assert/strict';
import test from 'node:test';
import type { DungeonEntry } from './builder-data.ts';
import { dropIndex, journalDrops, originSummary, pieceOrigin } from './item-origin-logic.ts';

test('the drop table says how many monsters drop an item and the best rate', () => {
  const index = dropIndex([
    { id: 1, drops: [{ itemId: 10, rate: '0.010000' }, { itemId: 11, rate: 'x' }] },
    { id: 2, drops: [{ itemId: 10, rate: 0.25 }] },
  ]);
  assert.deepEqual(index.get(10), { monsters: 2, bestRate: 0.25 });
  assert.equal(index.has(11), false, 'bad rates are skipped');
});

test('the Diario says where an item fell for you, newest first', () => {
  const fight = (dungeon: string, loot: { name: string; quantity: number }[], enemy = 'Jalató'): DungeonEntry =>
    ({ id: dungeon + loot.length, dungeon, stasis: 1, loot, enemies: [{ name: enemy, count: 1 }] }) as unknown as DungeonEntry;
  const journal = [fight('Mazmorra vieja', [{ name: 'Capa Ficticia', quantity: 1 }]), fight('', [{ name: 'capa ficticia', quantity: 2 }], 'Tofu'), fight('Otra', [])];
  assert.deepEqual(journalDrops(journal, 'Capa Ficticia'), [{ where: 'Tofu', quantity: 2 }, { where: 'Mazmorra vieja', quantity: 1 }]);
  assert.deepEqual(journalDrops(journal, ''), []);
});

test('each piece gets the easiest origin and the build a summary', () => {
  const recipe = { job_id: 78, level: 50, ingredients: [[1, 2]] as [number, number][] };
  const base = { owned: 0, recipes: [], jobLevels: {}, inventory: {} };
  assert.equal(pieceOrigin({ ...base, owned: 1, recipes: [recipe] }), 'owned');
  assert.equal(pieceOrigin({ ...base, recipes: [recipe], jobLevels: { 78: 60 }, inventory: { 1: 2 } }), 'craft-now');
  assert.equal(pieceOrigin({ ...base, recipes: [recipe], jobLevels: { 78: 40 }, inventory: { 1: 2 } }), 'craft', 'job too low');
  assert.equal(pieceOrigin({ ...base, drop: { monsters: 1, bestRate: .1 }, price: 5 }), 'drop');
  assert.equal(pieceOrigin({ ...base, price: 5 }), 'buy');
  assert.equal(pieceOrigin(base), 'unknown');
  assert.deepEqual(originSummary(['drop', 'craft', 'drop', 'owned']), [{ origin: 'owned', count: 1 }, { origin: 'craft', count: 1 }, { origin: 'drop', count: 2 }]);
});
