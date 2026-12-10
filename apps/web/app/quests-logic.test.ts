import assert from 'node:assert/strict';
import test from 'node:test';
import { localizeQuests, localizeReward, normalizeQuests, questKey, questView, WIKI_SITE, wikiUrl } from './quests-logic.ts';

// Rows shaped like the wiki's Cargo answer; fictitious quests.
const row = (title: Record<string, string>) => ({ title });
const rows = [
  row({ page: 'Isla de prueba (questline)', questGroup: 'Isla de prueba', name: 'Primer paso', level: '160', xp: '12,000', kamas: '', rewards: "[[Capa de prueba|Capa]]\n''Título''", type: 'Primary' }),
  row({ page: 'Isla de prueba (questline)', questGroup: 'Isla de prueba', name: 'Segundo paso', level: '172', xp: '15000', kamas: '300', rewards: '', type: 'Primary' }),
  row({ page: 'Tablón', questGroup: 'Tablón', name: 'Cazar jalatós', level: '170', xp: '4000', kamas: '', rewards: 'Ficha', type: 'Repeatable' }),
  row({ page: 'Lejos', questGroup: 'Lejos', name: 'Misión alta', level: '200', xp: '50000', kamas: '', rewards: '', type: 'Secondary' }),
  row({ page: 'Rara', questGroup: '', name: 'Sin tipo', level: '168', xp: '', kamas: '', rewards: '', type: '' }),
  row({ page: 'Rota', questGroup: '', name: '', level: '', xp: '', kamas: '', rewards: '', type: 'Primary' }),
  { nada: true },
];

test('wiki rows become quests: numbers, plain rewards, unknown types, broken rows out', () => {
  const quests = normalizeQuests(rows);
  assert.equal(quests.length, 5);
  assert.deepEqual([quests[0].xp, quests[0].kamas, quests[0].rewards], [12000, 0, ['Capa', 'Título']]);
  assert.equal(quests[4].type, 'Other');
  assert.equal(quests[4].group, 'Sin tipo', 'no questline: the quest is its own');
  assert.equal(normalizeQuests('nada').length, 0);
  assert.equal(wikiUrl('Isla de prueba (questline)'), 'https://wakfu.wiki.gg/wiki/Isla_de_prueba_(questline)');
});

test('the level band by questline, repeatables hidden, done quests out of the XP left', () => {
  const quests = normalizeQuests(rows);
  const view = questView(quests, 170);
  assert.deepEqual([view.from, view.to], [160, 175]);
  assert.deepEqual(view.groups.map(group => group.group), ['Isla de prueba', 'Sin tipo'], 'by level; 200 and the repeatable out');
  assert.equal(view.xpLeft, 27000);
  const done = new Set([questKey(quests[0])]);
  const after = questView(quests, 170, { done });
  assert.equal(after.xpLeft, 15000);
  assert.equal(after.groups[0].quests.length, 1, 'done quests hidden');
  assert.equal(questView(quests, 170, { done, showDone: true }).groups[0].quests.length, 2);
  assert.equal(questView(quests, 170, { types: ['Repeatable'] }).count, 1);
});

test('a search looks at every level: name, questline or reward', () => {
  const quests = normalizeQuests(rows);
  assert.deepEqual(questView(quests, 20, { query: 'alta' }).groups.map(group => group.group), ['Lejos']);
  assert.equal(questView(quests, 20, { query: 'CAPA' }).count, 1, 'rewards, case aside');
});

const texts = (quests: Record<string, string>, rewards: Record<string, string> = {}, emotes: Record<string, string> = {}) => ({ quests, rewards, emotes });

test('names from the install translate quests and are searchable; the rest stay in English', () => {
  const quests = localizeQuests(normalizeQuests(rows), texts({ 'primer paso': 'Paso uno', 'misión alta': 'Misión alta' }));
  assert.equal(quests[0].local, 'Paso uno');
  assert.equal(quests[1].local, undefined);
  assert.equal(quests[3].local, undefined, 'same name: nothing to add');
  assert.equal(questView(quests, 170, { query: 'paso uno' }).count, 1);
  assert.equal(localizeQuests(quests, null), quests);
});

test('rewards in Spanish: items, emotes, titles and tagged pets; unknown ones as the wiki has them', () => {
  const t = texts({ x: 'y' }, { 'celestial bag': 'Bolsa celestial', 'young drheller': 'Bebé perforatroz', inescapable: 'Ineluctable' }, { bow: 'Saludar' });
  assert.equal(localizeReward('Celestial Bag', t), 'Bolsa celestial');
  assert.equal(localizeReward('Emote Bow', t), 'Gesto: Saludar');
  assert.equal(localizeReward('Emote Dance', t), 'Emote Dance');
  assert.equal(localizeReward('Title unlocked: Inescapable', t), 'Título: Ineluctable');
  assert.equal(localizeReward('Title unlocked: Misty Voyager', t), 'Título: Misty Voyager');
  assert.equal(localizeReward('Young Drheller (pet)', t), 'Bebé perforatroz (mascota)');
  assert.equal(localizeReward('Wooden Door', t), 'Wooden Door');
  const [quest] = localizeQuests([{ page: 'p', name: 'Q', group: 'Q', type: 'Primary', level: 1, xp: 0, kamas: 0, rewards: ['Celestial Bag', 'Wooden Door'] }], t);
  assert.deepEqual(quest.localRewards, ['Bolsa celestial', 'Wooden Door']);
});

test('prototype keys in untrusted wiki rows do not leak functions or crash search', () => {
  const malicious = [{ title: { page: 'P', name: 'constructor', questGroup: 'G', level: '50', type: 'toString', xp: '10', kamas: '0', rewards: 'valueOf\nEmote toString' } }];
  const [quest] = localizeQuests(normalizeQuests(malicious), texts({ x: 'y' }));
  assert.equal(quest.type, 'Other');
  assert.equal(quest.local, undefined);
  assert.equal(quest.localRewards, undefined);
  assert.equal(questView([quest], 50, { types: ['Other'], query: 'constructor' }).count, 1);
});

test('the desktop lets the app download from the wiki (CSP connect-src)', async () => {
  const { readFile } = await import('node:fs/promises');
  const conf = JSON.parse(await readFile(new URL('../../desktop/src-tauri/tauri.conf.json', import.meta.url), 'utf8'));
  const connect: string = conf.app.security.csp['connect-src'];
  assert.ok(connect.split(/\s+/).includes(WIKI_SITE), 'without it WebView2 blocks the quest list (the browser tests have no CSP)');
});
