import assert from 'node:assert/strict';
import test from 'node:test';
import { readPersisted, writePersisted } from './persisted-state.ts';

function mockStorage() {
  const map = new Map<string, string>();
  const storage = {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
    clear: () => { map.clear(); },
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() { return map.size; },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true });
  return map;
}

test('readPersisted / writePersisted round-trip primitives, arrays and partial objects safely', () => {
  mockStorage();
  writePersisted('eq.sort', 'cheapest');
  assert.equal(readPersisted('eq.sort', 'level'), 'cheapest');

  writePersisted('eq.sum', ['elemental', 'melee']);
  assert.deepEqual(readPersisted<string[]>('eq.sum', []), ['elemental', 'melee']);

  // Partial object stored from an older version merges with fallback defaults.
  writePersisted('eq.filters', { minLevel: 150 });
  assert.deepEqual(readPersisted('eq.filters', { minLevel: null as number | null, maxLevel: 200 }), {
    minLevel: 150,
    maxLevel: 200,
  });
});

test('readPersisted falls back cleanly on corrupt JSON or mismatched type', () => {
  const map = mockStorage();
  map.set('elioscope.ui.bad', '{not-json');
  assert.equal(readPersisted('bad', 'default'), 'default');

  map.set('elioscope.ui.wrong', JSON.stringify(42));
  assert.deepEqual(readPersisted<string[]>('wrong', ['a']), ['a']);
});
