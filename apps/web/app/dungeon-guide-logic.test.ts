import assert from 'node:assert/strict';
import test from 'node:test';
import { dungeonForFight, dungeonGuideUrl, dungeonToOpenAlone, dungeonLabel, findDungeon, searchDungeons, guideAnchor, guideRange, type DungeonInfo } from './dungeon-guide-logic.ts';
import { dungeonTactics } from './dungeon-tactics.ts';

// Shaped like the community CDN's dungeons.json: [fr, en, es, pt].
const dungeons: DungeonInfo[] = [
  { id: 106, name: ['Donjon des Kannibouls', 'kanniball dungeon', 'mazmorra kanibola', 'calabouco dos kanibolas'], level: 171 },
  { id: 900, name: ['Cité Interdite', 'forbidden city', 'ciudad prohibida', 'cidade proibida'], level: 171 },
  { id: 901, name: ['Boss Ultime : Moon', 'ultimate boss: moon', 'jefe final: moon', 'chefe final: moon'], level: 171 },
  { id: 3, name: ['Antre du Meulou', "moowolf's lair", 'antro de maxilubo', 'antro do mulobo'], level: 81 },
];

test('level ranges follow the site: 1-20, then 15 levels each', () => {
  assert.equal(guideRange(1), '1-20');
  assert.equal(guideRange(20), '1-20');
  assert.equal(guideRange(21), '21-35');
  assert.equal(guideRange(81), '81-95');
  assert.equal(guideRange(171), '171-185');
  assert.equal(guideRange(230), '216-230');
});

test('anchors are made like the site makes them (checked on its 171-185 page)', () => {
  assert.equal(guideAnchor('Donjon des Kannibouls'), 'donjon-des-kannibouls');
  assert.equal(guideAnchor('Boss Ultime : Moon'), 'boss-ultime--moon');
  assert.equal(guideAnchor('Cité Interdite'), 'cité-interdite');
  assert.equal(dungeonGuideUrl(dungeons[0]), 'https://wakfu.guide/donjons/171-185/#donjon-des-kannibouls');
  assert.equal(dungeonGuideUrl(dungeons[1]), 'https://wakfu.guide/donjons/171-185/#cit%C3%A9-interdite');
  assert.equal(dungeonGuideUrl(dungeons[0], 'es'),
    'https://wakfu-guide.translate.goog/donjons/171-185/?_x_tr_sl=fr&_x_tr_tl=es&_x_tr_hl=es#donjon-des-kannibouls', 'in the app language');
  assert.equal(dungeonGuideUrl(dungeons[0], 'fr'), 'https://wakfu.guide/donjons/171-185/#donjon-des-kannibouls');
});

test('a Diario name finds its dungeon in any language and case', () => {
  assert.equal(findDungeon(dungeons, 'Mazmorra Kanibola')?.id, 106);
  assert.equal(findDungeon(dungeons, 'Cofre de la Mazmorra Kanibola')?.id, 106);
  assert.equal(findDungeon(dungeons, 'Antro de Maxilubo')?.id, 3);
  assert.equal(findDungeon(dungeons, 'Mazmorra inventada'), undefined);
  assert.equal(dungeonLabel(dungeons[0]), 'Mazmorra kanibola');
});

test('the fight tells its dungeon: badge first, then the monsters\' family', () => {
  const list: DungeonInfo[] = [
    ...dungeons,
    { id: 50, name: ['Néo-Pâturages des Bouftous', 'neo gobball pastures', 'neopastos de los jalatos', 'x'], level: 12 },
    { id: 51, name: ['Pâturages des Bouftous', 'gobball pastures', 'pastos de los jalatos', 'x'], level: 12 },
  ];
  assert.equal(dungeonForFight(list, { enemies: ['Kaníbola lug', 'Kaníbola zeprot', 'Tótem - FUEGO'] })?.id, 106);
  assert.equal(dungeonForFight(list, { enemies: ['Jalató Real', 'Jalató'] })?.id, 51, 'the plain dungeon over its «neo» copy');
  assert.equal(dungeonForFight(list, { badge: 'Antro de Maxilubo', enemies: ['Kaníbola lug'] })?.id, 3, 'the badge wins');
  assert.equal(dungeonForFight(list, { enemies: ['Pío azul'] }), undefined, 'no family in a dungeon name: nothing guessed');
  assert.equal(dungeonToOpenAlone(list, { badge: 'Antro de Maxilubo' })?.id, 3, 'the badge opens the guide by itself');
  assert.equal(dungeonToOpenAlone(list, { badge: null }), undefined, 'monsters alone (a Jalató in the fields) never open it by itself');
  assert.equal(dungeonToOpenAlone(list, { badge: 'Texto ilegible' }), undefined, 'an unreadable badge opens nothing');
});

test('the dungeon search reads names in any language and a level', () => {
  assert.deepEqual(searchDungeons(dungeons, 'kanib').map(d => d.id), [106]);
  assert.deepEqual(searchDungeons(dungeons, 'CITÉ').map(d => d.id), [900]);
  assert.deepEqual(searchDungeons(dungeons, '85').map(d => d.id), [3]);
  assert.equal(searchDungeons(dungeons, '').length, dungeons.length);
});

test('the Tropikes tactics stay on this dungeon and do not apply to Kannibouls', () => {
  const card = dungeonTactics({ id: 104 });
  assert.ok(card);
  assert.equal(card.steps.length, 3);
  assert.match(card.steps[1].detail, /casilla donde terminará/);
  assert.equal(dungeonTactics(dungeons[0]), undefined);
});
