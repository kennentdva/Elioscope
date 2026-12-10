/**
 * Per-build change history («Desde dónde empezó hasta dónde terminó»).
 * Keeps up to 20 lightweight local snapshots per build, always preserving the first baseline
 * (e.g. initial OCR scan from Wakfu) so the player can compare Start → Now or restore any step.
 */
import type { PieceEnchantment } from './builder-data.ts';

export type BuildSnapshotSource = 'ocr' | 'forge' | 'manual';

export type BuildSnapshot = {
  id: string;
  at: number;
  label: string;
  source: BuildSnapshotSource;
  level: number;
  equipped: Record<number, number>;
  enchantments?: Record<number, PieceEnchantment>;
  points?: Record<string, number>;
};

export const MAX_BUILD_HISTORY = 20;

export function sameEquipped(a: Record<number, number>, b: Record<number, number>): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every(slot => a[Number(slot)] === b[Number(slot)]);
}

/** Slots that changed between `before` and `after`, sorted by slot id. */
export function diffSnapshots(before: Record<number, number>, after: Record<number, number>): { slot: number; from?: number; to?: number }[] {
  const slots = new Set<number>([...Object.keys(before).map(Number), ...Object.keys(after).map(Number)]);
  return [...slots]
    .sort((a, b) => a - b)
    .flatMap(slot => (before[slot] === after[slot] ? [] : [{ slot, from: before[slot], to: after[slot] }]));
}

/**
 * Appends a snapshot to `history`, skipping consecutive duplicates of the exact same equipment,
 * and capping at `MAX_BUILD_HISTORY` while always preserving index 0 (the initial baseline).
 */
export function appendBuildSnapshot(
  history: readonly BuildSnapshot[] | undefined,
  snapshot: Omit<BuildSnapshot, 'id'> & { id?: string },
): BuildSnapshot[] {
  const list = [...(history ?? [])];
  const last = list[list.length - 1];
  if (last && sameEquipped(last.equipped, snapshot.equipped)
    && JSON.stringify(last.points ?? {}) === JSON.stringify(snapshot.points ?? {})
    && JSON.stringify(last.enchantments ?? {}) === JSON.stringify(snapshot.enchantments ?? {})
    && snapshot.source !== 'manual') {
    return list;
  }
  const entry: BuildSnapshot = {
    ...snapshot,
    id: snapshot.id ?? `snap-${snapshot.at}-${list.length}`,
    label: snapshot.label.trim().slice(0, 80) || 'Foto de la build',
    equipped: { ...snapshot.equipped },
    ...(snapshot.enchantments ? { enchantments: structuredClone(snapshot.enchantments) } : {}),
    ...(snapshot.points ? { points: { ...snapshot.points } } : {}),
  };
  list.push(entry);
  if (list.length <= MAX_BUILD_HISTORY) return list;
  // Always keep index 0 (initial baseline) + the newest MAX - 1 snapshots.
  return [list[0], ...list.slice(-(MAX_BUILD_HISTORY - 1))];
}

/** Removes a snapshot by id from `history`. */
export function removeBuildSnapshot(history: readonly BuildSnapshot[] | undefined, id: string): BuildSnapshot[] {
  return (history ?? []).filter(entry => entry.id !== id);
}

/** Sanitizes persisted snapshots when loading/migrating a build plan. */
export function normalizeBuildHistory(raw: unknown): BuildSnapshot[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: BuildSnapshot[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const id = typeof row.id === 'string' && row.id ? row.id.slice(0, 60) : `snap-${out.length}`;
    const at = typeof row.at === 'number' && Number.isFinite(row.at) && row.at > 0 ? Math.trunc(row.at) : 0;
    const label = typeof row.label === 'string' && row.label.trim() ? row.label.trim().slice(0, 80) : 'Foto guardada';
    const source: BuildSnapshotSource = row.source === 'ocr' || row.source === 'forge' || row.source === 'manual' ? row.source : 'manual';
    const level = typeof row.level === 'number' && Number.isInteger(row.level) && row.level > 0 ? Math.min(999, row.level) : 1;
    const equipped: Record<number, number> = {};
    if (row.equipped && typeof row.equipped === 'object') {
      for (const [slotKey, val] of Object.entries(row.equipped as Record<string, unknown>)) {
        const slot = Number(slotKey);
        if (String(slot) === slotKey && Number.isInteger(slot) && slot >= 1 && slot <= 15 && typeof val === 'number' && Number.isSafeInteger(val) && val > 0) {
          equipped[slot] = val;
        }
      }
    }
    const points = row.points && typeof row.points === 'object'
      ? Object.fromEntries(Object.entries(row.points as Record<string, unknown>).filter(([, v]) => typeof v === 'number' && Number.isInteger(v) && v > 0)) as Record<string, number>
      : undefined;
    const enchantments = row.enchantments && typeof row.enchantments === 'object'
      ? row.enchantments as Record<number, PieceEnchantment>
      : undefined;
    out.push({ id, at, label, source, level, equipped, ...(points && Object.keys(points).length ? { points } : {}), ...(enchantments && Object.keys(enchantments).length ? { enchantments } : {}) });
    if (out.length >= MAX_BUILD_HISTORY) break;
  }
  return out.length ? out : undefined;
}
