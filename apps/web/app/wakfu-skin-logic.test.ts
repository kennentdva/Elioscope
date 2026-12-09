import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseTheme, MOBS, pickMobs, shade, themeVariables, type InstalledTheme } from './wakfu-skin-logic.ts';

test('a game theme becomes app colours, only for the colours it defines', () => {
  const vars = themeVariables({ windowBackgroundColor: '#1d2026', oddCellColor: '#24272e', wakfuColor: '#47DBD3', questObjectiveColor: '#ffe186aa' });
  assert.equal(vars['--surface'], '#1d2026');
  assert.equal(vars['--row-alt'], '#24272e');
  assert.equal(vars['--wakfu'], '#47dbd3');
  assert.equal(vars['--quest'], '#ffe186', 'alpha byte dropped');
  assert.ok(vars['--deep'] < vars['--surface'], 'deep is darker');
  assert.equal(vars['--gold'], undefined, 'not in the theme: the palette keeps its own');
  assert.deepEqual(themeVariables({ windowBackgroundColor: 'rojo' }), {});
  assert.equal(shade('#808080', 1), '#ffffff');
  assert.equal(shade('#808080', -1), '#000000');
});

test('the app follows the saved theme, or the only one installed', () => {
  const night: InstalledTheme = { id: 'night', name: 'Nightflow', colors: {} };
  const sun: InstalledTheme = { id: 'sun', name: 'Sol', colors: {} };
  assert.equal(chooseTheme([night], null), night);
  assert.equal(chooseTheme([night, sun], null), null, 'several: the player picks');
  assert.equal(chooseTheme([night, sun], 'sun'), sun);
  assert.equal(chooseTheme([night], 'none'), null);
  assert.equal(chooseTheme([], null), null);
});

test('monster picks are repeatable per seed, without repeats', () => {
  const a = pickMobs(42, 5);
  assert.deepEqual(a, pickMobs(42, 5));
  assert.equal(new Set(a.map(mob => mob.id)).size, 5);
  assert.notDeepEqual(a, pickMobs(43, 5));
  assert.equal(pickMobs(1, 999).length, MOBS.length);
});
