import assert from 'node:assert/strict';
import test from 'node:test';
import type { Workspace } from './builder-data.ts';
import { applyBuildState, buildState, emptyUndo, recordChange, redoStep, undoStep, UNDO_LIMIT } from './build-undo-logic.ts';

const base = { title: 'Iop fuego', level: 200, equipped: { 9: 100 }, points: {}, records: [], journal: [], inventory: { 5: 2 } } as unknown as Workspace;

test('undo puts the previous piece back, redo brings the change again, and other data is untouched', () => {
  const after = { ...base, equipped: { 9: 200 }, inventory: { 5: 9 } } as Workspace;
  const stack = recordChange(emptyUndo, buildState(base), buildState(after), 1000);
  const back = undoStep(stack, buildState(after));
  assert.ok(back);
  const undone = applyBuildState(after, back.state);
  assert.deepEqual(undone.equipped, { 9: 100 });
  assert.deepEqual(undone.inventory, { 5: 9 }, 'the inventory is not part of the build');
  const again = redoStep(back.stack, buildState(undone));
  assert.deepEqual(applyBuildState(undone, again!.state).equipped, { 9: 200 });
  assert.equal(undoStep(emptyUndo, buildState(base)), null);
});

test('typing a name is one step; a later or different change is another; a new change clears redo', () => {
  const t = (title: string) => buildState({ ...base, title } as Workspace);
  let stack = recordChange(emptyUndo, t('I'), t('Io'), 1000);
  stack = recordChange(stack, t('Io'), t('Iop'), 1300);
  assert.equal(stack.past.length, 1, 'keystrokes close together merge');
  assert.equal(stack.past[0].title, 'I');
  stack = recordChange(stack, t('Iop'), t('Iop!'), 5000);
  assert.equal(stack.past.length, 2, 'a pause makes a new step');
  stack = recordChange(stack, buildState(base), buildState({ ...base, level: 150 } as Workspace), 5100);
  assert.equal(stack.past.length, 3, 'another field is another step');
  const back = undoStep(stack, buildState(base))!;
  assert.equal(back.stack.future.length, 1);
  assert.equal(recordChange(back.stack, buildState(base), buildState({ ...base, level: 1 } as Workspace), 9000).future.length, 0);
});

test('a removed field comes back removed, and the stack keeps only the last steps', () => {
  const withNotes = { ...base, notes: 'Rotación' } as Workspace;
  assert.equal('notes' in applyBuildState(withNotes, buildState(base)), false);
  let stack = emptyUndo;
  for (let i = 0; i < UNDO_LIMIT + 10; i++) stack = recordChange(stack, buildState({ ...base, level: i } as Workspace), buildState({ ...base, level: i + 1 } as Workspace), i * 10_000);
  assert.equal(stack.past.length, UNDO_LIMIT);
});
