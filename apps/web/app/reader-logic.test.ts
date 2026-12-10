import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanOcr, findSpellBox, looksLikeItemBox, type ReadLine } from './reader-logic.ts';

// Lines as the reader returns them for the game's box of «Sangre Tatuada» (from a real capture),
// plus library headings on the right that must stay out.
const line = (text: string, x: number, y: number, h = 14): ReadLine => ({ text, x, y, w: 200, h });
const lines: ReadLine[] = [
  line('Biblioteca de hechizos', 947, 292, 18),
  line('Sangre Tatuada', 591, 378, 20),
  line('PASIVO', 704, 473),
  line('Bonus de PdV para el sacrógrito:', 588, 497),
  line('800% de su nivel (+1.368)', 604, 517),
  line('Corazón Sanguíneo pasa a 2 turnos', 588, 557),
  line('de intervalo de lanzamiento', 588, 577),
  line('EI sacrógrito gana PdV, pero ya no', 589, 601),
  line('turno.', 589, 641),
  line('Hechizos neutros', 947, 600, 16),
  line('Build de franja 110', 259, 803),
];

test('the spell box is the column under a known spell name', () => {
  const read = findSpellBox(lines, [{ spell: 5051, name: 'Sangre Tatuada' }, { spell: 4795, name: 'Virilidad' }]);
  assert.ok(read);
  assert.equal(read.spell, 5051);
  assert.equal(read.kind, 'Pasivo');
  assert.deepEqual(read.lines, [
    'Bonus de PdV para el sacrógrito:', '800% de su nivel (+1.368)', 'Corazón Sanguíneo pasa a 2 turnos',
    'de intervalo de lanzamiento', 'El sacrógrito gana PdV, pero ya no', 'turno.',
  ]);
});

test('without a known spell title nothing is read', () => {
  assert.equal(findSpellBox(lines, [{ spell: 1, name: 'Flecha Ardiente' }]), null);
  assert.equal(findSpellBox([], [{ spell: 5051, name: 'Sangre Tatuada' }]), null);
});

test('OCR slips on the game font are fixed', () => {
  assert.equal(cleanOcr('EI  sacrógrito'), 'El sacrógrito');
});

import { findItemBox } from './reader-logic.ts';
import { shardDefinitions, shardValue } from './enchantments-logic.ts';

// «Kú Lelé» as read from a real capture: yellow, green, green, yellow sockets; 4 orange shard lines.
const amulet: ReadLine[] = [
  line('Legendario', 590, 393), line('Kú Lelé', 587, 418, 20), line('[Amuleto]', 670, 468),
  line('NIV.', 848, 470), line('155', 848, 488), line('EFECTOS', 702, 512),
  line('1 PA', 618, 537), line('96 Dominio distancia', 618, 609),
  { ...line('20 Resistencia a la tierra', 618, 657), tint: 'orange' },
  { ...line('19 Dominio espalda', 618, 681), tint: 'orange' },
  { ...line('9) 19 Dominio espalda', 600, 705), tint: 'orange' },
  { ...line('19 Dominio de melé', 618, 729), tint: 'orange' },
];
const items = [
  { item_id: 1, name: 'Kú Lelé', level: 155, quality: 4, slot_ids: [2] },
  { item_id: 2, name: 'Kú Lelé', level: 155, quality: 3, slot_ids: [2] },
];

test('an item box gives the piece, its sockets and the level of each shard', () => {
  const read = findItemBox(amulet, [4, 2, 2, 4], items, shardDefinitions, shardValue);
  assert.ok(read);
  assert.equal(read.itemId, 1);
  assert.deepEqual(read.sockets, [
    { color: 4, shard: 27107, level: 8 }, { color: 2, shard: 27101, level: 8 },
    { color: 2, shard: 27101, level: 8 }, { color: 4, shard: 27097, level: 8 },
  ]);
});

test('without the rarity tag over the name it is not an item box', () => {
  assert.equal(findItemBox(amulet.filter(entry => entry.text !== 'Legendario'), [], items, shardDefinitions, shardValue), null);
});

test('with no socket colours seen, each shard gives its own colour', () => {
  const read = findItemBox(amulet, [], items, shardDefinitions, shardValue);
  assert.deepEqual(read?.sockets.map(socket => socket.color), [1, 2, 2, 1]);
});

test('an item box is told apart from the mouse resting on the map, even when not recognised', () => {
  assert.equal(looksLikeItemBox([line('Mítico', 600, 300), line('La zarpq', 600, 320)]), true);
  assert.equal(looksLikeItemBox([line('Riktus Enmascarado', 600, 300), line('Nivel 200', 600, 320)]), false);
});

test('the glow goes around the game box, not around stray text in the read area', async () => {
  const { readBoxBounds } = await import('./reader-logic.ts');
  const line = (text: string, x: number, y: number, w = 200, h = 16) => ({ text, x, y, w, h });
  const lines = [
    line('Canal general: hola', 20, 900, 300), // chat far below
    line('La zarpa', 600, 300, 120, 20),
    line('Nivel 200', 600, 326),
    line('[Arma]', 600, 350, 60),
    line('+120 Dominio berserker', 600, 380, 220),
    line('Mítico', 760, 404, 60),
  ];
  assert.deepEqual(readBoxBounds(lines), { x: 600, y: 300, w: 220, h: 120 });
  assert.equal(readBoxBounds([line('solo', 0, 0)]), null);
});

test('text far below the item box (chat, another window) is not read as part of the piece', () => {
  // An orange chat line 300 px under the box looked like a fifth shard before.
  const withChat = [...amulet, { ...line('19 Dominio de melé', 618, 1040), tint: 'orange' }];
  const read = findItemBox(withChat, [], items, shardDefinitions, shardValue);
  assert.equal(read?.shardLines.length, 4);
  assert.equal(read?.sockets.length, 4);
});

// Real OCR of two captures (Windows OCR on the game's small font): the rarity tag read with bits
// of its frame, «Nefi» read as «Neti», and a long name wrapped onto two lines.
test('OCR slips: a wrong letter, a noisy rarity tag and a name on two lines still find the piece', () => {
  const catalog = [
    { item_id: 10, name: 'Capa de Nefi', level: 155, quality: 7, slot_ids: [6] },
    { item_id: 11, name: 'Hombreras de Riktus enmascarado', level: 169, quality: 3, slot_ids: [3] },
    { item_id: 12, name: 'Hombreras de Riktus', level: 50, quality: 2, slot_ids: [3] },
  ];
  const cape: ReadLine[] = [
    line('[Épicg:', 513, 700), line('Capa de Neti', 513, 728), line('[Capa)', 597, 778),
    line('Precio medio: 47.661 K', 573, 798), line('Niv.', 880, 783), line('155', 880, 800),
    line('209 PdV', 539, 878), line('65 Dominio crítico', 539, 902),
  ];
  assert.equal(findItemBox(cape, [], catalog, shardDefinitions, shardValue)?.itemId, 10);
  const shoulders: ReadLine[] = [
    line('Poseídos: 0 g', 924, 410), line('Mítico', 932, 450), line('Hombreras de Riktus', 928, 476),
    line('enmascarado', 928, 502), line('(Hombreras)', 1012, 552), line('169', 1190, 572), line('171 PdV', 959, 641),
  ];
  assert.equal(findItemBox(shoulders, [], catalog, shardDefinitions, shardValue)?.itemId, 11, 'the two lines together, not the shorter name');
  assert.equal(findItemBox([line('{Épic@', 513, 700), line('Capa de Nada', 513, 728)], [], catalog, shardDefinitions, shardValue), null,
    'two wrong letters in a short name is another item, not a slip');
});
