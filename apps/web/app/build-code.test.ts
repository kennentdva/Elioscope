import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPiecesInLoot, decodeBuild, encodeBuild, importBuild, missingBuildItems } from './build-code.ts';
import { initialWorkspace } from './builder-data.ts';
import { openBuild } from './builder-logic.ts';

const build = {
  job: 11, roles: ['tank' as const], level: 170,
  pieces: { 1: 26494, 9: 100, 6: 200 },
  points: { major_ap: 1, int_res: 10, nonsense: 5 },
  enchantments: { 9: { sockets: [{ color: 1 as const }] } },
};

test('a build code round-trips class, roles, pieces, points and shards', () => {
  const code = encodeBuild(build);
  assert.match(code, /^e1\.[A-Za-z0-9_-]+$/);
  const back = decodeBuild(code)!;
  assert.equal(back.job, 11);
  assert.deepEqual(back.roles, ['tank']);
  assert.deepEqual(back.pieces, build.pieces);
  assert.deepEqual(back.points, { major_ap: 1, int_res: 10 });
  assert.deepEqual(back.enchantments, build.enchantments);
});

test('malformed, oversized or empty codes are rejected', () => {
  const b64 = (value: unknown) => 'e1.' + btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  for (const bad of ['', 'e2.abc', 'e1.', 'e1.!!!', 'e1.' + 'a'.repeat(7000), b64([]), b64({ l: 0, p: { 1: 5 } }), b64({ l: 170, p: {} }), b64({ l: 170, p: { 99: 5 } }), b64({ l: 170, p: { 1: 'x' } })]) {
    assert.equal(decodeBuild(bad), null, bad.slice(0, 20));
  }
});

test('import creates a separate set and leaves shared stock and the original set intact', () => {
  const original = { ...initialWorkspace, activeBuildId: 'original', title: 'Original', inventory: { 100: 3 }, equipped: { 9: 42 } };
  const imported = importBuild(original, 'copy', decodeBuild(encodeBuild(build))!);
  assert.equal(imported.activeBuildId, 'copy');
  assert.deepEqual(imported.equipped, build.pieces);
  assert.deepEqual(imported.enchantments, build.enchantments);
  assert.equal(imported.aptitudes.ap, 1);
  assert.equal(imported.inventory, original.inventory);
  assert.equal(imported.records, original.records);
  assert.deepEqual(openBuild(imported, 'original').equipped, original.equipped);
});

test('the professions handoff subtracts owned quantities without spending stock', () => {
  const inventory = { 10: 1, 20: 2 };
  assert.deepEqual(missingBuildItems({ 1: 10, 2: 10, 3: 20, 4: 30 }, inventory), [
    { itemId: 10, quantity: 1 }, { itemId: 30, quantity: 1 },
  ]);
  assert.deepEqual(inventory, { 10: 1, 20: 2 });
});

test('the extended code preserves the element choices, deck, and fixed pieces in a new set', () => {
  const deck = { spells: [8644, 8645], passives: [8670] };
  const pins = { 9: 100 };
  const code = encodeBuild({ ...build, job: 20, deck, pins, elements: [3, 1] });
  const decoded = decodeBuild(code)!;
  assert.deepEqual(decoded.deck, deck);
  assert.deepEqual(decoded.pins, pins);
  const next = importBuild(initialWorkspace, 'extended', decoded);
  assert.deepEqual(next.elements, [3, 1]);
  assert.deepEqual(next.deck, deck);
  assert.deepEqual(next.pins, pins);
});

test('pieces of a target build are recognised in the loot the log reads', () => {
  const wanted = new Map([[101, 'Sombrero de Gúltar'], [202, 'Capa del Jalató']]);
  const loot = [{ name: 'sombrero de gultar', quantity: 1 }, { name: 'Piel de jalató', quantity: 6 }, { name: 'Capa del Jalató', quantity: 2 }];
  assert.deepEqual(buildPiecesInLoot(loot, wanted), [{ itemId: 101, quantity: 1 }, { itemId: 202, quantity: 2 }]);
  assert.deepEqual(buildPiecesInLoot([{ name: 'Piel de jalató', quantity: 6 }], wanted), []);
});
