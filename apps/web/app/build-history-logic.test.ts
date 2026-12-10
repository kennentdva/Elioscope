import assert from 'node:assert/strict';
import test from 'node:test';
import { appendBuildSnapshot, diffSnapshots, MAX_BUILD_HISTORY, normalizeBuildHistory, removeBuildSnapshot } from './build-history-logic.ts';
import { normalizeWorkspace } from './builder-logic.ts';
import { initialWorkspace } from './builder-data.ts';

test('build history preserves the initial baseline even past MAX_BUILD_HISTORY and deduplicates consecutive identical states', () => {
  let history = appendBuildSnapshot(undefined, {
    id: 'start',
    at: 1000,
    label: 'Inicio · OCR',
    source: 'ocr',
    level: 170,
    equipped: { 9: 100, 11: 200 },
  });
  // Consecutive identical forge snapshot is skipped.
  history = appendBuildSnapshot(history, {
    at: 2000,
    label: 'Armador',
    source: 'forge',
    level: 170,
    equipped: { 9: 100, 11: 200 },
  });
  assert.equal(history.length, 1);

  for (let i = 1; i <= MAX_BUILD_HISTORY + 5; i++) {
    history = appendBuildSnapshot(history, {
      at: 2000 + i,
      label: `Cambio ${i}`,
      source: 'forge',
      level: 170,
      equipped: { 9: 100 + i, 11: 200 },
    });
  }
  assert.equal(history.length, MAX_BUILD_HISTORY);
  assert.equal(history[0].id, 'start', 'initial OCR baseline is always preserved');
  assert.equal(history[history.length - 1].label, `Cambio ${MAX_BUILD_HISTORY + 5}`);

  const diffs = diffSnapshots(history[0].equipped, history[history.length - 1].equipped);
  assert.deepEqual(diffs, [{ slot: 9, from: 100, to: 100 + MAX_BUILD_HISTORY + 5 }]);

  const afterDelete = removeBuildSnapshot(history, history[1].id);
  assert.equal(afterDelete.length, MAX_BUILD_HISTORY - 1);
});

test('build history survives workspace normalization and stays isolated per build', () => {
  const snap = {
    id: 'ocr-1',
    at: 1700000000000,
    label: 'Inicio OCR',
    source: 'ocr' as const,
    level: 170,
    equipped: { 9: 500, 7: 600 },
    points: { major_ap: 1 },
  };
  const ws = normalizeWorkspace({
    ...initialWorkspace,
    history: [snap],
  });
  assert.equal(ws.history?.length, 1);
  assert.equal(ws.history?.[0].label, 'Inicio OCR');
  assert.deepEqual(ws.history?.[0].equipped, { 9: 500, 7: 600 });
  assert.equal(normalizeBuildHistory([]), undefined);
});
