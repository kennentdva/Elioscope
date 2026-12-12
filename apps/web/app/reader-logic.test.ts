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
import { enchantmentCharacteristics, shardDefinitions, shardValue } from './enchantments-logic.ts';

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

import { readEnchantment } from './reader-logic.ts';

test('reading a helmet again replaces stale distance shards with the observed melee mastery', () => {
  const helmet = { item_id: 22757, name: 'Gafas wobóticas', level: 155, quality: 4, slot_ids: [9] };
  const lines: ReadLine[] = [
    line('Legendario', 590, 393), line(helmet.name, 587, 418, 20), line('[Casco]', 670, 468),
    line('NIV.', 848, 470), line('155', 848, 488), line('EFECTOS', 702, 512),
    line('201 PdV', 618, 537), line('75 Placaje', 618, 561), line('36 Dominio de melé', 618, 609),
    ...[657, 681, 705].map(y => ({ ...line('38 Dominio de melé', 618, y), tint: 'orange' as const })),
  ];
  const read = findItemBox(lines, [1, 1, 1, 2], [helmet], shardDefinitions, shardValue);
  assert.ok(read);
  const previous = { sockets: [{ color: 1 as const, shard: 27098, level: 8 }] };
  const applied = readEnchantment(previous, read);
  assert.deepEqual(applied.sockets.map(socket => socket.shard), [27097, 27097, 27097, undefined]);
  assert.deepEqual(enchantmentCharacteristics(9, helmet, applied), { mastery_melee: 114 });
});

// «Botas de Kovak» as the reader saw them on a 2026-12-09 capture: gold, red, red, gold sockets,
// four orange earth-resistance shard lines, and the sublimation under the price with its stack
// count stuck on («6 y:»). Ids are made up; the shards are the real ones.
const kovak: ReadLine[] = [
  line('Reliquia', 399, 132, 14), line('Botas de Kovak', 397, 157, 18), line('Precio medio: 267.000 k', 455, 228, 12),
  line('Ruina cíclica II 6 y:', 400, 245, 13), line('Efectos O', 398, 272, 13), line('IPA', 424, 302, 12),
  line('467 PdV', 423, 349, 13), line('250 Dominio elemental', 424, 397, 13), line('6) 15 Resistencia crítica', 399, 467, 16),
  { ...line('44 Resistencia a la tierra', 424, 493, 13), tint: 'orange' },
  { ...line('0 50 Resistencia a la tierra', 400, 515, 16), tint: 'orange' },
  { ...line('50 Resistencia a la tierra', 425, 541, 13), tint: 'orange' },
  { ...line('0 50 Resistencia a la tierra', 400, 563, 16), tint: 'orange' },
  line('Niv.', 650, 210, 10), line('215', 651, 228, 12),
];
const subs = [{ id: 1, name: 'Ruina I' }, { id: 2, name: 'Ruina II' }, { id: 3, name: 'Ruina cíclica II' }, { id: 4, name: 'Ruina cíclica I' }];

test('a read item brings its sublimation and every shard, whatever colour the stat icon is', () => {
  const read = findItemBox(kovak, [4, 1, 1, 4], [{ item_id: 7, name: 'Botas de Kovak', level: 215, quality: 5, slot_ids: [5] }], shardDefinitions, shardValue, subs);
  assert.ok(read);
  assert.deepEqual(read.sublimation, { id: 3, name: 'Ruina cíclica II' }, 'the longest name, not «Ruina cíclica I»');
  assert.deepEqual(read.sockets.map(socket => [socket.color, socket.level]), [[4, 9], [1, 10], [1, 10], [4, 10]]);
  assert.ok(read.sockets.every(socket => socket.shard === shardDefinitions.find(shard => shard.label === 'Resistencia a la tierra')?.id));
  assert.equal(findItemBox(kovak, [4, 1, 1, 4], [{ item_id: 7, name: 'Botas de Kovak', level: 215, quality: 5, slot_ids: [5] }], shardDefinitions, shardValue)?.sublimation, undefined);
});

test('the rarity tag is found with its frame stuck to the word', () => {
  // «Épico» as the OCR read it on the same capture.
  const helmet: ReadLine[] = [line('fpicóJ', 778, 572, 18), line('Casco de rayaptil', 778, 600, 22), line('(Casco)', 862, 650, 16),
    { ...line('30 Dominio distancia', 806, 912, 13), tint: 'orange' }, line('215', 1032, 670, 12)];
  assert.equal(findItemBox(helmet, [4], [{ item_id: 8, name: 'Casco de rayaptil', level: 215, quality: 7, slot_ids: [9] }], shardDefinitions, shardValue)?.itemId, 8);
});

test('equipping a read keeps what the read did not see', () => {
  const before = { sockets: [{ color: 2 as const }], specialSublimation: 9, sublimation: 5 };
  assert.deepEqual(readEnchantment(before, { sockets: [{ color: 1, shard: 27097, level: 10 }], sublimation: { id: 3, name: 'x' } }),
    { sockets: [{ color: 1, shard: 27097, level: 10 }], specialSublimation: 9, sublimation: 3 });
  assert.deepEqual(readEnchantment(before, { sockets: [] }), before);
  assert.deepEqual(readEnchantment(undefined, { sockets: [] }), { sockets: [] });
});

import { spellBaseDamage, spellLayout } from './reader-logic.ts';

test('a read spell is laid out like the game box, wrapped lines joined', () => {
  // «Ejecución» as the reader saved it on 2026-12-09.
  const layout = spellLayout(['Coste I @', 'lizos', 'Alcance 1-7', 'EFECTOS', 'Ejecución (Niv. 1) :', '-50 resistencia elemental',
    'Si el tymador mata al objetivo', 'durante su turno:', "Daños ' : 69", 'CONDICIONES', 'Lanzable 2 veces por turno',
    'Retira resistencias elementales al', 'objetivo y le inflige daños de fuego. Si', 'el tymador mata al objetivo durante', 'su turno, recupera PA.']);
  assert.equal(layout.ap, 1);
  assert.equal(layout.range, '1-7');
  assert.deepEqual(layout.header, [], 'icon junk is left out');
  assert.deepEqual(layout.effects, ['Ejecución (Niv. 1):', '-50 resistencia elemental', 'Si el tymador mata al objetivo durante su turno:', 'Daños: 69']);
  assert.deepEqual(layout.conditions, ['Lanzable 2 veces por turno']);
  assert.equal(layout.description, 'Retira resistencias elementales al objetivo y le inflige daños de fuego. Si el tymador mata al objetivo durante su turno, recupera PA.');
});

test('a passive read keeps its lines when the box has no sections', () => {
  const layout = spellLayout(['Bonus de PdV para el sacrógrito:', '800% de su nivel (+1.368)', 'El sacrógrito gana PdV, pero ya no', 'turno.']);
  assert.deepEqual(layout.header, ['Bonus de PdV para el sacrógrito:', '800% de su nivel (+1.368)', 'El sacrógrito gana PdV, pero ya no turno.']);
});

test('an empty socket in the middle does not push the next shard out', () => {
  // «Cetwo del Wey» on the 2026-12-09 capture: red, red, blue, red; the blue one empty.
  const staff: ReadLine[] = [line('Legendario', 1072, 32, 13), line('Cetwo del Wey', 1068, 56, 22),
    line('(Bastón (Dos manos)) Niv.', 1152, 106, 16), line('155', 1322, 126, 12), line('Efectos Utilización O', 1070, 152, 14),
    line('1 PA', 1096, 180, 12), line('200 PdV', 1096, 204, 13), line('70 Placaje', 1096, 228, 16),
    line('106 Dominio elemental', 1096, 252, 13), line('48 Dominio de melé', 1096, 276, 14),
    line('* 5% de golpe crítico', 1071, 298, 18), line('39 Resistencia 9)', 1096, 322, 16),
    { ...line('38 Dominio distancia', 1096, 348, 13), tint: 'orange' },
    { ...line('38 Dominio distancia', 1096, 372, 13), tint: 'orange' },
    { ...line('38 Dominio distancia', 1096, 396, 12), tint: 'orange' }];
  const read = findItemBox(staff, [1, 1, 3, 1], [{ item_id: 9, name: 'Cetwo del Wey', level: 155, quality: 4, slot_ids: [1] }], shardDefinitions, shardValue);
  assert.deepEqual(read?.sockets.map(socket => [socket.color, socket.level ?? null]), [[1, 8], [1, 8], [3, null], [1, 8]]);
});

test('Botas innovadoras keeps all four earth shards when Windows OCR reads 40 as 4C)', () => {
  const boots: ReadLine[] = [line('Mítico', 100, 30), line('Botas innovadoras', 100, 54, 20),
    line("JO' (Botas)", 155, 92), line('Niv.', 340, 93), line('Precio medio: 12.000 k', 155, 112),
    line('167', 340, 113), line('EFECTOS', 200, 138), line('26 Dominio de melé', 127, 162),
    ...['4C)', '40', '4C)', '40'].map((amount, index) => ({ ...line(`${amount} Resistencia a la tierra`, 127, 186 + 24 * index), tint: 'orange' }))];
  const item = { item_id: 19136, name: 'Botas innovadoras', level: 167, quality: 3, slot_ids: [5] };
  const read = findItemBox(boots, [1, 4, 1, 1], [item], shardDefinitions, shardValue);
  assert.ok(read);
  assert.deepEqual(read.sockets.map(socket => socket.shard), [27107, 27107, 27107, 27107]);
  assert.deepEqual(enchantmentCharacteristics(5, item, readEnchantment(undefined, read)), { res_earth: 160 });
});

test('«rn» read for «m» still finds the piece, not a look-alike', () => {
  const ring: ReadLine[] = [line('Legendario', 100, 30), line('Anillo rnnívoro', 100, 54, 20), line('155', 300, 120)];
  const catalog = [{ item_id: 1, name: 'Anillo Mnívoro', level: 155, quality: 4, slot_ids: [3, 4] },
    { item_id: 2, name: 'Anillo kanívoro', level: 185, quality: 4, slot_ids: [3, 4] }];
  assert.equal(findItemBox(ring, [], catalog, shardDefinitions, shardValue)?.itemId, 1);
});

import { averagePriceOf } from './reader-logic.ts';

test('the game average price is read from the item box, OCR slips included', () => {
  assert.equal(averagePriceOf('Precio medio: 25.327 k'), 25327);
  assert.equal(averagePriceOf('Precto medio: 298.000 k'), 298000);
  assert.equal(averagePriceOf('Precio 477.272 k'), undefined, 'without «medio» it could be anything');
  assert.equal(averagePriceOf('Precio medio: indisponible'), undefined);
  // The Kovak capture: the box carries it, so the read does too.
  assert.equal(findItemBox(kovak, [4, 1, 1, 4], [{ item_id: 7, name: 'Botas de Kovak', level: 215, quality: 5, slot_ids: [5] }], shardDefinitions, shardValue)?.averagePrice, 267000);
});

test('the elements of «Dominio/Resistencia de N elementos» come with the read and are kept on equip', () => {
  // «Coraza Riktus de élite» on the 2026-12-09 capture: Dominio earth+air, Resistencia water+earth.
  const chest: ReadLine[] = [line('Mítico', 1545, 680), line('Coraza Riktus de élite', 1543, 704, 20), line('169', 1798, 780),
    line('1 PA', 1570, 828), { ...line('79 Dominio 9', 1570, 924), elements: [2, 3] }, { ...line('56 Resistencia', 1570, 948), elements: [2, 1] },
    { ...line('40 Resistencia al aire', 1570, 972), tint: 'orange', elements: [3] }];
  const read = findItemBox(chest, [3, 3], [{ item_id: 5, name: 'Coraza Riktus de élite', level: 169, quality: 3, slot_ids: [7] }], shardDefinitions, shardValue);
  assert.deepEqual(read?.masteryElements, [2, 3]);
  assert.deepEqual(read?.resistanceElements, [2, 1], 'the base line, not the orange shard one');
  assert.deepEqual(readEnchantment(undefined, read!).resistanceElements, [1, 2]);
});

test('the base damage of a spell is its first unconditional «Daños» line', () => {
  assert.equal(spellBaseDamage(['Fuego (Niv. 2):', 'Daños: 1.234', 'Si el objetivo está en llamas:', 'Daños: 99']), 1234);
  assert.equal(spellBaseDamage(['Ejecución (Niv. 1):', '-50 resistencia elemental', 'Si el tymador mata al objetivo durante su turno:', 'Daños: 69']), undefined,
    'damage that only happens on a kill is not the base');
  assert.equal(spellBaseDamage(['Si está a distancia:', 'Daños: 10', 'Otro efecto (Niv. 1):', 'Daños: 45']), 45, 'a new heading ends the condition');
  assert.equal(spellBaseDamage(['Cura: 40']), undefined);
});
