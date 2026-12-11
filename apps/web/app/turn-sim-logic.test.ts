import assert from 'node:assert/strict';
import test from 'node:test';
import { turnResult } from './turn-sim-logic.ts';

const cast = (name: string, ap: number | null, casts: number, normal: number | null, critical: number | null) =>
  ({ spell: name.length, name, ap, casts, normal, critical });

test('a turn adds every cast, weighs critical hits by the critical chance and checks the AP', () => {
  const result = turnResult([cast('Flecha', 3, 2, 1000, 1250), cast('Golpe', 4, 1, 2000, 2500), cast('Nada', 2, 0, 50, 60)], 12, 20);
  assert.equal(result.ap, 10);
  assert.equal(result.overBudget, 0);
  assert.equal(result.floor, 4000);
  assert.equal(result.ceiling, 5000);
  assert.equal(result.expected, 4200, '80 % normal + 20 % critical');
  assert.deepEqual(result.missing, []);
});

test('a turn over the AP of the build says by how much, and spells without data are listed', () => {
  const result = turnResult([cast('Flecha', 3, 4, 1000, 1250), cast('Sin datos', 2, 1, null, null)], 12, 150);
  assert.equal(result.ap, 14);
  assert.equal(result.overBudget, 2);
  assert.equal(result.expected, 5000, 'critical chance is capped at 100 %');
  assert.deepEqual(result.missing, ['Sin datos']);
});
