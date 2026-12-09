import assert from 'node:assert/strict';
import test from 'node:test';
import { characterHistory, historyCharacters, INDIRECT_ROW, spellTurnMatrix, trend } from './combat-history-logic.ts';
import type { DungeonEntry } from './builder-data.ts';

const cast = (name: string, ...amounts: number[]) => ({
  name, crit: false, summon: false, caster: 'Kenboom', icon: null,
  hits: amounts.map(amount => ({ amount, element: 'fire', target: 'Jalató', blocked: false })), heals: [], shields: [],
});
const turn = (turnId: number, spells: ReturnType<typeof cast>[], indirect = 0) => ({
  turnId, spells, others: indirect ? [{ label: 'Veneno', amount: indirect }] : [], healOthers: [], shieldOthers: [],
});

test('each spell gets its damage per turn and the turn where it hit hardest', () => {
  const matrix = spellTurnMatrix({ turns: [
    turn(1, [cast('Bomba', 100), cast('Bomba', 50)]),
    turn(2, [cast('Ruin', 300)], 40),
    turn(3, [cast('Bomba', 400, 20)]),
  ] });
  assert.equal(matrix.turns, 3);
  const bomb = matrix.rows.find(row => row.name === 'Bomba')!;
  assert.deepEqual(bomb.perTurn, [150, 0, 420]);
  assert.equal(bomb.bestTurn, 2);
  assert.equal(matrix.rows[0].name, 'Bomba');
  assert.deepEqual(matrix.rows.find(row => row.name === INDIRECT_ROW)?.perTurn, [0, 40, 0]);
  assert.deepEqual(matrix.perTurnTotal, [150, 340, 420]);
  assert.equal(matrix.max, 420);
});

test('casts without damage (buffs, placement) do not add rows', () => {
  assert.equal(spellTurnMatrix({ turns: [turn(1, [cast('Huidizo')])] }).rows.length, 0);
});

const entry = (at: number, allies: DungeonEntry['allies'], outcome: 'victory' | 'defeat' = 'victory'): DungeonEntry => ({
  id: String(at), occurred_at: at, dungeon: 'Cueva', stasis: 1, duration_min: 3, outcome, kamas_loot: 0, notes: '', allies,
} as DungeonEntry);

test('history keeps one point per fight of the character, oldest first, with damage per turn', () => {
  const journal = [
    entry(300, [{ name: 'Kenboom', damage: 9000, healing: 0, turnPace: { seconds: 60, turns: 6 } }]),
    entry(100, [{ name: 'Kenboom', damage: 4000, healing: 0 }, { name: 'Amiga', damage: 2000, healing: 500 }]),
    entry(200, [{ name: 'Amiga', damage: 1000, healing: 0 }]),
  ];
  // Kenboom has a fight with known turns: first, even with the same number of fights.
  assert.deepEqual(historyCharacters(journal), [{ name: 'Kenboom', fights: 2 }, { name: 'Amiga', fights: 2 }]);
  const points = characterHistory(journal, 'Kenboom');
  assert.deepEqual(points.map(point => point.at), [100, 300]);
  assert.equal(points[0].perTurn, null);
  assert.equal(points[1].perTurn, 1500);
  assert.equal(characterHistory(journal, 'Kenboom', 200).length, 1);
});

test('trend compares the last fights with the ones before', () => {
  assert.equal(trend([1, 2, 3]), null);
  const result = trend([100, 100, 100, 100, 100, 150, 150, 150, 150, 150])!;
  assert.equal(result.change, 0.5);
});
