import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { decodeDeckCode, deckSpellTable, encodeDeckCode } from './build-deck.ts';

const ids = JSON.parse(readFileSync(new URL('./spell-deck-ids.json', import.meta.url), 'utf8')) as Record<string, [number, number, string][]>;
const ocra = deckSpellTable(ids, 'cra');
const beliade = deckSpellTable(ids, 'bellaphone');
const ocraCode = '4818-4822-4815-4821-4819-4814-4774-4805-4806-4769-4810-4812-6945-5144-6960-6953-6948-6952';
const beliadeCode = '6:8644-8647-8650-8653-8656-8661-8646-8654-8651-8645-8648-8658-8649-8652-8655-8657-8660-8659-8674-0-0-0-0-0';

test('a real Ocra deck code fills 12 active spells and 6 passives in order', () => {
  const { deck, unknown } = decodeDeckCode(ocraCode, ocra, 12);
  assert.deepEqual(unknown, []);
  assert.equal(deck.spells.length, 12);
  assert.equal(deck.passives.length, 6);
  assert.equal(ocra.bySpell.get(4818)?.name, 'Flecha Perforante');
  assert.equal(deck.spells[0], ocra.bySpell.get(4818)?.icon);
  assert.equal(deck.passives[1], ocra.bySpell.get(5144)?.icon, 'Carnicería is a common passive');
});

test('a real Belíade code keeps 18 actives, one passive and the empty slots', () => {
  const { deck, unknown } = decodeDeckCode(beliadeCode, beliade, 18);
  assert.deepEqual(unknown, []);
  assert.equal(deck.spells.length, 18);
  assert.deepEqual(deck.passives, [beliade.bySpell.get(8674)?.icon]);
});

test('Elioscope writes the code in the same shape the game shows', () => {
  assert.equal(encodeDeckCode(decodeDeckCode(ocraCode, ocra, 12).deck, ocra, 12, false), ocraCode);
  assert.equal(encodeDeckCode(decodeDeckCode(beliadeCode, beliade, 18).deck, beliade, 18, true), beliadeCode);
  assert.equal(encodeDeckCode({ spells: [ocra.bySpell.get(4818)!.icon], passives: [] }, ocra, 12, false),
    `4818${'-0'.repeat(17)}`);
});

test('codes of another class or with a wrong shape are rejected', () => {
  assert.throws(() => decodeDeckCode('hola', ocra, 12), /código de baraja/);
  assert.throws(() => decodeDeckCode(beliadeCode, ocra, 12), /24 casillas/);
  const foreign = decodeDeckCode(ocraCode.replace('4818', '8644'), ocra, 12);
  assert.deepEqual(foreign.unknown, [8644]);
  assert.equal(foreign.deck.spells.length, 11);
});
