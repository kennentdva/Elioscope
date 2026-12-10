import assert from 'node:assert/strict';
import test from 'node:test';
import { tipIndex, tipParagraphs, usableTip, usableTips } from './tips-logic.ts';

// Shaped like the game's texts (escaped line breaks, highlight markup); fictitious.
const good = 'Cada oficio tiene una <text color="importantTextColor">máquina de artesanía</text>.\\nEstán en las naciones y marcadas en el mapa con un martillo.';

test('a tip reads as paragraphs with the highlighted words strong and other markup gone', () => {
  assert.deepEqual(tipParagraphs(good), [
    [{ text: 'Cada oficio tiene una ', strong: false }, { text: 'máquina de artesanía', strong: true }, { text: '.', strong: false }],
    [{ text: 'Están en las naciones y marcadas en el mapa con un martillo.', strong: false }],
  ]);
  assert.deepEqual(tipParagraphs('<b>Hola</b> mundo'), [[{ text: 'Hola mundo', strong: false }]]);
});

test('only tips: no tournament results, patch notes, English leftovers, lone lines or placeholders', () => {
  assert.ok(usableTip(good));
  assert.ok(!usableTip('¡Contemplen pues!'), 'too short to be advice');
  assert.ok(!usableTip('<u><text align="center">Copa 2019</text></u>\\nGanadores: un equipo muy bueno que ganó todo el torneo aquel año.'));
  assert.ok(!usableTip('Se han realizado equilibrados en las clases pandawa, sacrógrito, tymador e hipermago este mes.'));
  assert.ok(!usableTip('First Down: the team with the best time and the most kills in this dungeon wins.'));
  assert.ok(!usableTip('Ganas [#1] puntos al terminar la mazmorra del día, siempre que vayas en grupo completo.'));
});

test('the list drops broken rows and repeats; the tip of the day stays all day', () => {
  const tips = usableTips([[1, good], [2, good.replace('\\n', '\\n\\n')], ['x', good], [3, 'corto'], null]);
  assert.deepEqual(tips.map(tip => tip.id), [1], 'a repeat under another id is the same tip');
  assert.equal(tipIndex(10, 5), tipIndex(10, 5));
  assert.notEqual(tipIndex(10, 5, 1), tipIndex(10, 5));
  assert.equal(tipIndex(0, 5), -1);
});
