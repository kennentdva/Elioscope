import assert from 'node:assert/strict';
import test from 'node:test';
import { turnResult, typicalCasts } from './turn-sim-logic.ts';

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

test('typical casts per turn come from the saved fights of this character, by spell name', () => {
  const turn = (...names: string[]) => ({ spells: names.map(name => ({ name })) });
  const fighter = (name: string, local: boolean, turns: { spells: { name: string }[] }[]) => ({ name, isAlly: true, local, turns });
  const fights = [
    { fighters: [fighter('Kensra', true, [turn('Ataque Letal', 'Ataque Letal', 'Flecha'), turn('Ataque Letal', 'Ataque Letal'), turn()]),
      fighter('Otro', false, [turn('Flecha', 'Flecha', 'Flecha')])] },
    { fighters: [fighter('Kensra', true, [turn('Ataque Letal', 'Flecha', 'Flecha', 'Nube')])] },
  ];
  const typical = typicalCasts(fights, ['Ataque Letal', 'Flecha'], 'kensra');
  assert.equal(typical.turns, 3, 'turns without casts (dead, passed) do not count');
  assert.deepEqual(typical.casts, { 'Ataque Letal': 2, Flecha: 1 }, '5/3 → 2 and 3/3 → 1; spells outside the deck are left out');
  assert.equal(typicalCasts(fights, ['Flecha'], undefined).turns, 3, 'without a name, the player\'s own fighter (local)');
  assert.deepEqual(typicalCasts([], ['Flecha'], 'Kensra'), { turns: 0, casts: {} });
});
