import assert from 'node:assert/strict';
import test from 'node:test';
import type { IndexItem } from './builder-data.ts';
import { parsePieceList } from './piece-list-logic.ts';

const item = (item_id: number, name: string, level: number, slot_ids: number[], quality = 4, blocked_slots: number[] = []) =>
  ({ item_id, name, level, quality, slot_ids, blocked_slots, rarity: 'ordinary', stats: {} }) as unknown as IndexItem;

const catalog = [
  item(1, 'Casco del Ogrest', 200, [9], 3),
  item(2, 'Casco del Ogrest', 200, [9], 4),
  item(3, 'Anillo de Púas', 185, [3, 4]),
  item(4, 'Gran Espada Rúnica', 200, [1], 4, [2]),
  item(5, 'Daga Pequeña', 50, [2]),
  item(6, "Botas d'Arcilla", 170, [5]),
];

test('a copied list fills the slots by name, with rings on both hands and the best rarity by default', () => {
  const text = 'Casco: Casco del Ogrest\nNv. 185 Anillo de Púas\nanillo de puas\n+500 Dominio\nBotas d’Arcilla - Legendario';
  const result = parsePieceList(text, catalog);
  assert.deepEqual(result.pieces, { 9: 2, 3: 3, 4: 3, 5: 6 });
  assert.equal(result.level, 200);
  assert.deepEqual(result.unmatched, [], 'stat lines are not reported');
});

test('the rarity named on the line wins, and a two-handed weapon keeps the off hand empty', () => {
  const result = parsePieceList('Casco del Ogrest (Mítico)\nGran Espada Rúnica\nDaga Pequeña', catalog);
  assert.equal(result.pieces[9], 1, 'mythic asked, mythic taken');
  assert.equal(result.pieces[1], 4);
  assert.equal(result.pieces[2], undefined, 'the two-hander blocks the second hand');
});

test('names that are not in the catalog are reported, not guessed', () => {
  const result = parsePieceList('Capa Inventada\nCasco del Ogrest', catalog);
  assert.deepEqual(result.unmatched, ['Capa Inventada']);
  assert.deepEqual(result.pieces, { 9: 2 });
  assert.equal(parsePieceList('', catalog).level, null);
});
