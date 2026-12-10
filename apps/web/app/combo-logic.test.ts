import assert from 'node:assert/strict';
import test from 'node:test';
import type { NativeFight } from './combat-native.ts';
import { comboFighters, comboName, comboProgress, pickCombo, seenSpells, usualTurn } from './combo-logic.ts';

const cast = (name: string, icon: string | null = null, summon = false) =>
  ({ name, icon, summon, crit: false, caster: '', hits: [], heals: [], shields: [] });
const fighter = (name: string, local: boolean, turns: string[][], isAlly = true) => ({
  name, local, isAlly, breedId: isAlly ? 1 : 2,
  turns: turns.map((spells, turnId) => ({ turnId, spells: spells.map(spell => cast(spell, `https://cdn.test/${spell}.png`)), others: [], healOthers: [], shieldOthers: [] })),
});
const fight = (...fighters: ReturnType<typeof fighter>[]) => ({ fighters }) as unknown as NativeFight;

test('the plan waits for its next step: off-plan casts in between do not undo progress', () => {
  const steps = ['Flecha ardiente', 'Lluvia', 'Flecha ardiente'];
  assert.equal(comboProgress(steps, []), 0);
  assert.equal(comboProgress(steps, ['flecha ARDIENTE']), 1, 'case and accents do not matter');
  assert.equal(comboProgress(steps, ['Flecha ardiente', 'Curación', 'Lluvia']), 2);
  assert.equal(comboProgress(steps, ['Lluvia', 'Flecha ardiente']), 1, 'order matters');
  assert.equal(comboProgress(steps, ['Flecha ardiente', 'Lluvia', 'Flecha ardiente', 'Lluvia']), 3, 'done stays done');
});

test('fighters for combos: the player first, never enemies; spells by use, summons out', () => {
  const fights = [
    fight(fighter('Amigo', false, [['Golpe']]), fighter('Pruebo', true, [['Flecha', 'Lluvia'], ['Flecha']]), fighter('Jalató', false, [['Mordisco']], false)),
    fight(fighter('Amigo', false, [['Golpe']])),
  ];
  assert.deepEqual(comboFighters(fights), ['Pruebo', 'Amigo']);
  const spells = seenSpells(fights, 'Pruebo');
  assert.deepEqual(spells.map(spell => [spell.name, spell.casts]), [['Flecha', 2], ['Lluvia', 1]]);
  assert.equal(spells[0].icon, 'https://cdn.test/Flecha.png');
  assert.equal(spells[0].description, null, 'no text sent: none invented');
  const pruebo = fighter('Pruebo', true, [['Flecha']]);
  Object.assign(pruebo.turns[0].spells[0], { description: 'Inflige daños de fuego.' });
  const described = [fight(pruebo)];
  assert.equal(seenSpells(described, 'Pruebo')[0].description, 'Inflige daños de fuego.');
});

test('usual turn: the order repeated most, only when it happened at least twice', () => {
  const once = [fight(fighter('Pruebo', true, [['A', 'B'], ['C', 'D']]))];
  assert.deepEqual(usualTurn(once, 'Pruebo'), []);
  const twice = [fight(fighter('Pruebo', true, [['A', 'B', 'C'], ['D'], ['A', 'B', 'C'], ['C', 'D']]))];
  assert.deepEqual(usualTurn(twice, 'Pruebo'), ['A', 'B', 'C']);
});

test('several combos: the main one until the casts say otherwise, then the one followed best', () => {
  const plan = (name: string, steps: string[]) => ({ fighter: 'Pruebo', name, steps, icons: [] });
  const plans = [plan('', ['Flecha', 'Lluvia']), plan('Grupo', ['Lluvia', 'Explosiva', 'Flecha']), plan('Vacío', [])];
  assert.equal(comboName(plans[0]), 'Principal', 'old combos without a name');
  assert.equal(pickCombo(plans, [])?.plan.name, '', 'no cast yet: the first one');
  assert.deepEqual([pickCombo(plans, ['Lluvia'])?.plan.name, pickCombo(plans, ['Lluvia'])?.done], ['Grupo', 1]);
  assert.equal(pickCombo(plans, ['Flecha', 'Lluvia'])?.plan.name, '', 'a tie keeps the first one');
  assert.equal(pickCombo(plans, ['Lluvia', 'Explosiva'])?.done, 2);
  assert.equal(pickCombo([plan('Vacío', [])], ['Flecha']), null);
});
