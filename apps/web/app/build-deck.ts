export type BuildDeck = { spells: number[]; passives: number[] };

export const spellLimit = (job?: number) => job === 20 ? 18 : 12;

export function normalizeBuildDeck(raw: unknown, job?: number): BuildDeck | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const source = raw as Partial<BuildDeck>;
  const ids = (value: unknown) => Array.isArray(value)
    ? [...new Set(value.filter(id => Number.isSafeInteger(id) && id > 0 && id <= 0xffffffff))] as number[]
    : [];
  const spells = ids(source.spells).slice(0, spellLimit(job));
  const active = new Set(spells);
  const passives = ids(source.passives).filter(id => !active.has(id)).slice(0, 6);
  return spells.length || passives.length ? { spells, passives } : undefined;
}

export function normalizeBuildElements(value: unknown): number[] | undefined {
  return Array.isArray(value) ? [...new Set(value.filter(element => Number.isInteger(element) && element >= 0 && element < 4))] : undefined;
}
