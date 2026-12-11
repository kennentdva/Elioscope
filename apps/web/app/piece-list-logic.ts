/**
 * «Pegar lista de piezas»: a build typed or copied from another site (Zenith, a forum, a chat)
 * as text, one piece per line. Only the names are used, matched against the official catalog,
 * so nothing from the other site is needed or stored.
 */
import { slotNames, type IndexItem } from './builder-data.ts';

export type PieceListResult = {
  /** Slot → item id, filled in line order. */
  pieces: Record<number, number>;
  /** Highest level among the pieces found: the build's level. */
  level: number | null;
  /** Lines that look like a piece name but match no catalog item (to tell the player). */
  unmatched: string[];
};

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[’']/g, ' ').replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();

// Words a copied line carries besides the name: level, rarity, slot. Removed before matching.
const rarityWords: Record<string, number> = {
  comun: 0, inusual: 1, raro: 2, rara: 2, mitico: 3, mitica: 3, legendario: 4, legendaria: 4,
  reliquia: 5, recuerdo: 6, epico: 7, epica: 7,
  common: 0, unusual: 1, rare: 2, mythical: 3, legendary: 4, relic: 5, souvenir: 6, epic: 7,
};
const noise = new Set(['nv', 'niv', 'nivel', 'lvl', 'level', 'lv']);
// «Casco: Casco del Ogrest». Slot words are only dropped as such a prefix: many names contain them.
const slotPrefix = new RegExp(`^\\s*(?:${Object.values(slotNames).map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\s*:`, 'i');

function cleanLine(line: string): { name: string; quality?: number; level?: number } {
  let quality: number | undefined;
  let level: number | undefined;
  const words = plain(line.replace(slotPrefix, '')).split(' ').filter(word => {
    if (word in rarityWords) { quality = rarityWords[word]; return false; }
    if (/^\d{1,3}$/.test(word)) { level = Number(word); return false; }
    return !noise.has(word);
  });
  return { name: words.join(' '), quality, level };
}

/** Same name in several rarities: the one the line names, else the best rarity, then the highest level. */
function pick(candidates: IndexItem[], quality?: number, level?: number): IndexItem {
  const fit = candidates.filter(item => (quality === undefined || item.quality === quality) && (level === undefined || item.level === level));
  const pool = fit.length ? fit : candidates;
  return [...pool].sort((a, b) => (b.quality ?? 0) - (a.quality ?? 0) || b.level - a.level)[0];
}

export function parsePieceList(text: string, items: IndexItem[]): PieceListResult {
  const byName = new Map<string, IndexItem[]>();
  for (const item of items) {
    const key = plain(item.name);
    if (key.length < 3) continue;
    const list = byName.get(key);
    if (list) list.push(item); else byName.set(key, [item]);
  }
  const pieces: Record<number, number> = {};
  const blocked = new Set<number>();
  const unmatched: string[] = [];
  let level: number | null = null;
  for (const raw of text.split(/\r?\n|;/)) {
    const line = raw.trim();
    if (!line) continue;
    const { name, quality, level: lineLevel } = cleanLine(line);
    const candidates = name ? byName.get(name) : undefined;
    if (!candidates) {
      // Stat lines («+500 Dominio», «12 PA») are expected noise; only name-like lines are reported.
      if (name.length >= 3 && !/[0-9%+]/.test(line) && unmatched.length < 20) unmatched.push(line.slice(0, 80));
      continue;
    }
    const item = pick(candidates, quality, lineLevel);
    const slot = item.slot_ids.find(id => !(id in pieces) && !blocked.has(id));
    if (slot === undefined) continue;
    pieces[slot] = item.item_id;
    for (const other of item.blocked_slots) blocked.add(other);
    level = Math.max(level ?? 0, item.level);
  }
  return { pieces, level, unmatched };
}
