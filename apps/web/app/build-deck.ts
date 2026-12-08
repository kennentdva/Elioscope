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

/** One class's spells as the game's «Código de baraja» numbers them, with the icon Elioscope stores. */
export type DeckSpellTable = {
  bySpell: Map<number, { icon: number; name: string }>;
  byIcon: Map<number, { spell: number; name: string }>;
};

/** `rows` comes from spell-deck-ids.json (scripts/build-spell-deck-ids.mjs); common passives join every class. */
export type DeckSpellRow = [spell: number, icon: number, name: string, kind?: string, element?: number];

export function deckSpellTable(rows: Record<string, DeckSpellRow[]>, classKey: string): DeckSpellTable {
  const bySpell = new Map<number, { icon: number; name: string }>();
  const byIcon = new Map<number, { spell: number; name: string }>();
  for (const [spell, icon, name] of [...rows[classKey] ?? [], ...rows.commun ?? []]) {
    if (!bySpell.has(spell)) bySpell.set(spell, { icon, name });
    if (!byIcon.has(icon)) byIcon.set(icon, { spell, name });
  }
  return { bySpell, byIcon };
}

const passiveSlots = 6;

/**
 * Reads Wakfu's «Código de baraja»: `[n:]` then the active slots and the 6 passive slots joined
 * by `-`, with 0 for an empty slot (seen in real Ocra and Belíade codes). Spells of another class
 * are left out and listed in `unknown`.
 */
export function decodeDeckCode(code: string, table: DeckSpellTable, activeSlots: number): { deck: BuildDeck; unknown: number[] } {
  const match = /^(?:\d+:)?(\d+(?:-\d+)*)$/.exec(code.replace(/\s+/g, ''));
  if (!match) throw new Error('No es un código de baraja de Wakfu: cópialo con el botón junto a «Código de baraja».');
  const slots = match[1].split('-').map(Number);
  if (slots.length !== activeSlots + passiveSlots) {
    throw new Error(`Ese código tiene ${slots.length} casillas y esta clase usa ${activeSlots + passiveSlots}: ¿es de otra clase?`);
  }
  const unknown: number[] = [];
  const icons = (values: number[]) => values.flatMap(id => {
    if (!id) return [];
    const icon = table.bySpell.get(id)?.icon;
    if (icon === undefined) { unknown.push(id); return []; }
    return [icon];
  });
  return { deck: { spells: icons(slots.slice(0, activeSlots)), passives: icons(slots.slice(activeSlots)) }, unknown };
}

/** Writes the deck as a «Código de baraja». The `6:` prefix appears in Belíade codes; unverified for the rest. */
export function encodeDeckCode(deck: BuildDeck, table: DeckSpellTable, activeSlots: number, prefixed: boolean): string {
  const pad = (values: number[], size: number) => [...values.map(icon => table.byIcon.get(icon)?.spell ?? 0), ...Array(size).fill(0)].slice(0, size);
  return `${prefixed ? '6:' : ''}${[...pad(deck.spells, activeSlots), ...pad(deck.passives, passiveSlots)].join('-')}`;
}
