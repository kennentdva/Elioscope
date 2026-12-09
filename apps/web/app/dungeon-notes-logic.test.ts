import assert from 'node:assert/strict';
import test from 'node:test';
import type { DungeonEntry } from './builder-data.ts';
import { dungeonNotes } from './dungeon-notes-logic.ts';

let next = 0;
const run = (outcome: DungeonEntry['outcome'], minutes: number, enemies: string[], extra: Partial<DungeonEntry> = {}): DungeonEntry => ({
  id: `r${next += 1}`, occurred_at: next, dungeon: 'Mazmorra de prueba', stasis: 0, duration_min: minutes, outcome,
  kamas_loot: 0, notes: '', enemies: enemies.map(name => ({ name, count: 1 })), ...extra,
});

test('no fights there: no notes', () => {
  assert.equal(dungeonNotes([]), null);
});

test('notes from the Diario: record, times, stasis, broken challenges, consumables and who beats you', () => {
  const notes = dungeonNotes([
    run('victory', 12, ['Lymi', 'Ette'], { stasis: 6, challenges: [{ name: 'Distancia', passed: false, spell: 'Golpe', turnOf: 'Pruebo' }], consumed: [{ name: 'Pan', quantity: 2, uses: 2 }] }),
    run('victory', 9, ['Lymi', 'Ette'], { stasis: 6, challenges: [{ name: 'Distancia', passed: true }] }),
    run('victory', 15, ['Lymi'], { seen_stasis: 4 }),
    run('defeat', 6, ['Lymi', 'Karnívoro'], { stasis: 6, challenges: [{ name: 'Distancia', passed: false, spell: 'Golpe', turnOf: 'Pruebo' }, { name: 'Sin curas', passed: false }], consumed: [{ name: 'Pan', quantity: 2, uses: 2 }] }),
  ]);
  assert.ok(notes);
  assert.deepEqual([notes.runs, notes.wins, notes.losses], [4, 3, 1]);
  assert.deepEqual([notes.bestMin, notes.usualMin], [9, 12]);
  assert.equal(notes.stasis, 6, 'the stasis used most');
  assert.deepEqual(notes.challenges.map(c => [c.name, c.failed, c.passed]), [['Distancia', 2, 1], ['Sin curas', 1, 0]]);
  assert.deepEqual(notes.challenges[0].brokenBy, ['Golpe, turno de Pruebo'], 'the same cause once');
  assert.deepEqual(notes.consumed, [{ name: 'Pan', perFight: 1 }]);
  assert.deepEqual(notes.dangerous, ['Karnívoro'], 'Lymi is in every fight, won or lost: not the reason');
});
