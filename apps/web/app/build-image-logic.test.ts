import assert from 'node:assert/strict';
import test from 'node:test';
import { buildImagePieces } from './build-image-logic.ts';

test('the picture lists the pieces head to feet, then hands, with their sublimation', () => {
  const items: Record<number, { name: string; level: number; quality: number }> = {
    10: { name: 'Espada de prueba', level: 200, quality: 4 }, 20: { name: 'Casco de prueba', level: 200, quality: 7 }, 30: { name: 'Botas de prueba', level: 199, quality: 3 },
  };
  const pieces = buildImagePieces({ 1: 10, 9: 20, 5: 30, 2: 0 }, id => items[id], slot => (slot === 9 ? 'Influjo' : null));
  assert.deepEqual(pieces.map(piece => piece.slot), [9, 5, 1], 'empty slots are left out');
  assert.equal(pieces[0].sublimation, 'Influjo');
  assert.equal(buildImagePieces({ 9: 99 }, () => undefined)[0].name, 'Objeto 99');
});
