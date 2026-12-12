/**
 * Deshacer y rehacer de la build abierta (Ctrl+Z / Ctrl+Y): piezas, puntos, baraja, engarces,
 * nombre, nivel y notas. Solo la build: el inventario, el Diario o los precios no se deshacen.
 * Pure: the component keeps the stack in memory (it is lost on closing, like in any editor).
 */
import type { Workspace } from './builder-data.ts';

export const undoFields = ['title', 'level', 'equipped', 'points', 'deck', 'job', 'enchantments', 'elements', 'roles', 'pins', 'excluded', 'aptitudes', 'sex', 'notes'] as const;
export type BuildState = Pick<Workspace, typeof undoFields[number]>;
export type UndoStack = { past: BuildState[]; future: BuildState[]; lastAt: number; lastKeys: string };

export const emptyUndo: UndoStack = { past: [], future: [], lastAt: 0, lastKeys: '' };
/** Steps kept: enough for a session of changes without holding every keystroke. */
export const UNDO_LIMIT = 60;
/** Changes of the same fields this close together are one step (typing a name, moving points). */
export const UNDO_MERGE_MS = 800;

export function buildState(workspace: Workspace): BuildState {
  const state = {} as Record<string, unknown>;
  for (const key of undoFields) state[key] = workspace[key];
  return state as BuildState;
}

const changedKeys = (a: BuildState, b: BuildState) =>
  undoFields.filter(key => JSON.stringify(a[key]) !== JSON.stringify(b[key])).join(',');

export function sameBuildState(a: BuildState, b: BuildState): boolean {
  return changedKeys(a, b) === '';
}

/** A change from `before` to `after`: a new step, or the same step when it continues the last one. */
export function recordChange(stack: UndoStack, before: BuildState, after: BuildState, now: number): UndoStack {
  const keys = changedKeys(before, after);
  if (!keys) return stack;
  if (stack.past.length && keys === stack.lastKeys && now - stack.lastAt < UNDO_MERGE_MS) {
    return { ...stack, future: [], lastAt: now };
  }
  return { past: [...stack.past, before].slice(-UNDO_LIMIT), future: [], lastAt: now, lastKeys: keys };
}

export function undoStep(stack: UndoStack, current: BuildState): { stack: UndoStack; state: BuildState } | null {
  const state = stack.past.at(-1);
  if (!state) return null;
  return { state, stack: { past: stack.past.slice(0, -1), future: [...stack.future, current], lastAt: 0, lastKeys: '' } };
}

export function redoStep(stack: UndoStack, current: BuildState): { stack: UndoStack; state: BuildState } | null {
  const state = stack.future.at(-1);
  if (!state) return null;
  return { state, stack: { past: [...stack.past, current], future: stack.future.slice(0, -1), lastAt: 0, lastKeys: '' } };
}

/** Puts a remembered state back; fields absent in it are removed, as they were. */
export function applyBuildState(workspace: Workspace, state: BuildState): Workspace {
  const next = { ...workspace } as Record<string, unknown>;
  for (const key of undoFields) {
    if (state[key] === undefined) delete next[key];
    else next[key] = state[key];
  }
  return next as Workspace;
}
