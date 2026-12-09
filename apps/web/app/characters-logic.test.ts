import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addCharacter, bankKey, editCharacter, fightCharacter, groupCharacters, normalizeCharacters, removeCharacter, scopedInventory,
  storeStock, suggestCharacterNames, switchCharacter, whoHas, type CharacterState,
} from './characters-logic.ts';

const start = (): CharacterState & { savedBuilds?: Record<string, { characterId?: string; title: string }>; characterId?: string } => ({
  jobLevels: { 64: 120 }, inventory: { 1: 5 },
});
const draft = (name: string, account = 'Cuenta A', server = 'Ogrest') => ({ name, account, server, job: 2, sex: 0 as const, level: 150 });

test('the first character keeps what the player typed before having characters', () => {
  const state = addCharacter(start(), draft('Alfa'), 'a', true);
  assert.equal(state.activeCharacterId, 'a');
  assert.deepEqual(state.jobLevels, { 64: 120 });
  assert.deepEqual(state.inventory, { 1: 5 });
  assert.equal(state.looseProgress, undefined);
});

test('each character keeps its own job levels and inventory when switching', () => {
  let state = addCharacter(start(), draft('Alfa'), 'a', true);
  state = addCharacter(state, draft('Beta'), 'b', false);
  assert.equal(state.activeCharacterId, 'b');
  assert.deepEqual(state.inventory, {}, 'a new character starts empty');
  state = { ...state, jobLevels: { 40: 30 }, inventory: { 9: 1 } };
  state = switchCharacter(state, 'a');
  assert.deepEqual(state.jobLevels, { 64: 120 });
  assert.deepEqual(state.inventory, { 1: 5 });
  state = switchCharacter(state, 'b');
  assert.deepEqual(state.jobLevels, { 40: 30 });
  assert.deepEqual(state.inventory, { 9: 1 });
  // «Sin personaje» has its own (empty here) progress and gives it back.
  state = switchCharacter(state, undefined);
  assert.equal(state.activeCharacterId, undefined);
  state = { ...state, inventory: { 7: 7 } };
  state = switchCharacter(switchCharacter(state, 'a'), undefined);
  assert.deepEqual(state.inventory, { 7: 7 });
  assert.equal(switchCharacter(state, 'nadie'), state, 'unknown id changes nothing');
});

test('inventory scopes: character, + bank, server and account', () => {
  let state = addCharacter(start(), draft('Alfa', 'Cuenta A', 'Ogrest'), 'a', true);
  state = addCharacter(state, draft('Beta', 'Cuenta A', 'Ogrest'), 'b', false);
  state = { ...state, inventory: { 1: 1 } };
  state = addCharacter(state, draft('Gamma', 'Cuenta A', 'Pandora'), 'c', false);
  state = { ...state, inventory: { 1: 100 } };
  state = addCharacter(state, draft('Delta', 'Cuenta B', 'Ogrest'), 'd', false);
  state = { ...state, inventory: { 1: 1000 } };
  state = switchCharacter(state, 'a');
  state = storeStock(state, { 1: 10000 }, 'bank');
  assert.deepEqual(state.banks, { [bankKey('Cuenta A', 'Ogrest')]: { 1: 10000 } });
  assert.equal(scopedInventory(state, 'character')[1], 5);
  assert.equal(scopedInventory(state, 'bank')[1], 10005);
  assert.equal(scopedInventory(state, 'server')[1], 5 + 1 + 1000 + 10000, 'every character on Ogrest and its banks');
  assert.equal(scopedInventory(state, 'account')[1], 5 + 1 + 100 + 10000, 'every character of Cuenta A');
  assert.deepEqual(whoHas(state, 1).map(entry => entry.where), ['Alfa', 'Beta', 'Gamma', 'Delta', 'Banco de Cuenta A (Ogrest)']);
  // Without characters only the shown inventory counts.
  assert.deepEqual(scopedInventory({ inventory: { 3: 3 } }, 'account'), { 3: 3 });
});

test('removing a character leaves its builds as «Otras builds»', () => {
  let state = addCharacter(start(), draft('Alfa'), 'a', true);
  state = { ...state, characterId: 'a', savedBuilds: { x: { title: 'X', characterId: 'a' }, y: { title: 'Y' } } };
  state = removeCharacter(state, 'a');
  assert.equal(state.characters?.length, 0);
  assert.equal(state.activeCharacterId, undefined);
  assert.equal(state.characterId, undefined);
  assert.equal(state.savedBuilds?.x.characterId, undefined);
  assert.deepEqual(state.inventory, {}, 'loose progress is shown again');
});

test('characters are grouped by account and server, validated and suggested from the Diario', () => {
  let state = addCharacter(start(), draft('Alfa', 'A', 'Ogrest'), 'a', true);
  state = addCharacter(state, draft('Beta', 'a', 'ogrest'), 'b', false);
  state = addCharacter(state, draft('Gamma', 'B', 'Pandora'), 'c', false);
  state = editCharacter(state, 'c', { name: '  Gama ', level: 999 });
  const groups = groupCharacters(state.characters!);
  assert.deepEqual(groups.map(group => [group.account, group.servers.map(server => [server.server, server.characters.map(c => c.name)])]),
    [['A', [['Ogrest', ['Alfa', 'Beta']]]], ['B', [['Pandora', ['Gama']]]]]);
  assert.equal(state.characters![2].level, 245);
  assert.deepEqual(normalizeCharacters([{ id: 'x', name: 'X', job: 500, account: '' }, { id: 'x', name: 'dup' }, { name: 'sin id' }]),
    [{ id: 'x', name: 'X', account: 'Mi cuenta', server: 'Servidor' }]);
  assert.deepEqual(suggestCharacterNames(['Zeta', 'alfa', 'Zeta', 'Omega'], state.characters!), ['Zeta', 'Omega']);
});

test('fight character: one of mine on my side is suggested; the active one or several of mine are not', () => {
  const mine = [
    { id: 'a', name: 'Pruebo', account: 'x', server: 'y' },
    { id: 'b', name: 'Otrita', account: 'x', server: 'y' },
  ];
  assert.equal(fightCharacter(mine, 'a', ['otrita ', 'Amigo'])?.id, 'b', 'by name, case and spaces aside');
  assert.equal(fightCharacter(mine, 'b', ['Otrita', 'Amigo']), undefined, 'already the active one');
  assert.equal(fightCharacter(mine, 'a', ['Pruebo', 'Otrita']), undefined, 'multi-account: not guessed');
  assert.equal(fightCharacter(mine, 'a', ['Amigo']), undefined, 'none of mine');
});
