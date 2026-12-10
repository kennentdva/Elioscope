/**
 * Reader mode: the desktop app reads (OCR) the text around the mouse while it rests over Wakfu.
 * This finds the game's spell box in those lines: its title is a known spell name, and the box
 * is the column of lines right under it.
 */
export type ReadLine = { text: string; x: number; y: number; w: number; h: number; tint?: string };
/**
 * Where the game's box is on screen, from the lines read: the biggest group of lines
 * stacked close together (other text in the read area — chat, names — stays out).
 */
export function readBoxBounds(lines: ReadLine[]): { x: number; y: number; w: number; h: number } | null {
  const sorted = lines.filter(line => line.w > 0 && line.h > 0).sort((a, b) => a.y - b.y);
  const groups: ReadLine[][] = [];
  for (const line of sorted) {
    const group = groups.find(candidate => {
      const last = candidate.at(-1)!;
      const gap = line.y - (last.y + last.h);
      const left = Math.min(...candidate.map(entry => entry.x)), right = Math.max(...candidate.map(entry => entry.x + entry.w));
      return gap <= Math.max(28, last.h * 2.2) && line.x < right + 40 && line.x + line.w > left - 40;
    });
    if (group) group.push(line); else groups.push([line]);
  }
  const best = groups.sort((a, b) => b.length - a.length)[0];
  if (!best || best.length < 2) return null;
  const x = Math.min(...best.map(line => line.x)), y = Math.min(...best.map(line => line.y));
  return { x, y, w: Math.max(...best.map(line => line.x + line.w)) - x, h: Math.max(...best.map(line => line.y + line.h)) - y };
}

export type KnownSpell = { spell: number; name: string };
export type ReadSpell = { spell: number; name: string; kind?: 'Pasivo' | 'Activo'; lines: string[] };

const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();

/** Common Windows OCR slips on the game font. */
export function cleanOcr(text: string): string {
  return text.replace(/\bEI\b/g, 'El').replace(/\bIa\b/g, 'la').replace(/\s+/g, ' ').trim();
}

export function findSpellBox(lines: ReadLine[], known: KnownSpell[]): ReadSpell | null {
  const byName = new Map(known.map(entry => [fold(entry.name), entry]));
  const titles = lines.filter(line => byName.has(fold(line.text))).sort((a, b) => a.y - b.y);
  const title = titles[0];
  if (!title) return null;
  const spell = byName.get(fold(title.text))!;
  const lineHeight = Math.max(10, title.h * 0.8);
  const column = lines
    .filter(line => line !== title && line.y > title.y && line.x >= title.x - 14 && line.x <= title.x + 340)
    .sort((a, b) => a.y - b.y);
  const body: ReadLine[] = [];
  let bottom = title.y + title.h;
  for (const line of column) {
    // The box ends where the column stops: a jump bigger than a few lines.
    // Under the title the game draws the spell icon: the first gap can be large.
    if (line.y - bottom > (body.length ? lineHeight * 4.5 : 140)) break;
    body.push(line);
    bottom = Math.max(bottom, line.y + line.h);
  }
  const texts = body.map(line => cleanOcr(line.text)).filter(Boolean);
  const kindIndex = texts.findIndex(text => /^(pasivo|activo)$/i.test(text));
  const kind = kindIndex >= 0 ? (/^p/i.test(texts[kindIndex]) ? 'Pasivo' : 'Activo') : undefined;
  const content = texts.filter((_, index) => index !== kindIndex);
  if (!content.length) return null;
  return { spell: spell.spell, name: spell.name, kind, lines: content };
}

const storageKey = 'elioscope.spell-read';
export type StoredRead = Record<number, { lines: string[]; at: number }>;

export function storedSpellReads(): StoredRead {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? '{}') as StoredRead;
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

export function storeSpellRead(read: ReadSpell, at = Date.now()): StoredRead {
  const next = { ...storedSpellReads(), [read.spell]: { lines: read.lines.slice(0, 40), at } };
  localStorage.setItem(storageKey, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent('elioscope:spell-read', { detail: read }));
  return next;
}

/* ---------- Items: the game's box of a piece, with its shards ---------- */

export type KnownItem = { item_id: number; name: string; level: number; quality?: number; slot_ids: number[] };
export type ShardInfo = { id: number; label: string; color: 1 | 2 | 3 };
export type ReadSocket = { color: 1 | 2 | 3 | 4; shard?: number; level?: number };
export type ReadItem = { itemId: number; name: string; level: number; slot: number; sockets: ReadSocket[]; shardLines: string[] };

const rarityWords: Record<string, number> = {
  comun: 0, inusual: 1, raro: 2, mitico: 3, legendario: 4, reliquia: 5, recuerdo: 6, epico: 7,
};

/** Edit distance, giving up past `limit` (names are compared against the whole catalog). */
function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, current[j]);
    }
    if (best > limit) return limit + 1;
    previous = current;
  }
  return previous[b.length];
}

/**
 * The rarity tag as read. The OCR reads bits of the tag's frame as letters («[Épicg:»,
 * «{Épic@»): only the letters count, and the word may carry one wrong or extra letter.
 */
function rarityOf(text: string): number | undefined {
  const word = fold(text).replace(/[^a-z]/g, '');
  if (rarityWords[word] !== undefined) return rarityWords[word];
  for (const [name, quality] of Object.entries(rarityWords)) {
    if (word.length > name.length + 2 || word.length < name.length - 1) continue;
    if (word.startsWith(name.slice(0, Math.max(4, name.length - 1))) || editDistance(word, name, 1) <= 1) return quality;
  }
  return undefined;
}

const nameKey = (text: string) => fold(text).replace(/[^a-z0-9ñ' ]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Items with this name. The game's small font makes the OCR swap a letter («Capa de Neti» for
 * «Capa de Nefi»): long names may differ by one letter, or two from 16 letters on.
 */
function knownName(text: string, byName: Map<string, KnownItem[]>): KnownItem[] | undefined {
  const key = nameKey(text);
  if (key.length < 3) return undefined;
  const exact = byName.get(key);
  if (exact) return exact;
  const limit = key.length >= 16 ? 2 : key.length >= 7 ? 1 : 0;
  if (!limit) return undefined;
  let best: { distance: number; items: KnownItem[] } | undefined;
  for (const [name, items] of byName) {
    const distance = editDistance(key, name, limit);
    if (distance <= limit && (!best || distance < best.distance)) best = { distance, items };
  }
  return best?.items;
}

/**
 * Finds an item box: a known item name under a rarity word. Orange lines are its shards,
 * `sockets` the colours the reader saw next to the icon. `valueOf(shard, level, slot)` gives a
 * shard's number so its level can be worked out from the text.
 */
export function findItemBox(
  lines: ReadLine[],
  sockets: number[],
  items: KnownItem[],
  shards: ShardInfo[],
  valueOf: (shard: number, level: number, slot: number) => number,
): ReadItem | null {
  const byName = new Map<string, KnownItem[]>();
  for (const item of items) {
    const key = nameKey(item.name);
    byName.set(key, [...(byName.get(key) ?? []), item]);
  }
  const sorted = [...lines].sort((a, b) => a.y - b.y);
  for (const [index, tag] of sorted.entries()) {
    // The rarity tag sits right above the name; without it this is not an item box.
    const quality = rarityOf(tag.text);
    if (quality === undefined) continue;
    const first = sorted.slice(index + 1, index + 4).find(other => Math.abs(other.x - tag.x) < 40 && other.y - tag.y < 60);
    if (!first) continue;
    // Long names wrap onto a second line («Hombreras de Riktus» / «enmascarado»).
    const second = sorted.slice(sorted.indexOf(first) + 1, sorted.indexOf(first) + 3)
      .find(other => Math.abs(other.x - first.x) < 30 && other.y - first.y < first.h * 2.2 && other.y > first.y);
    const named = (second && knownName(`${first.text} ${second.text}`, byName)) ? { candidates: knownName(`${first.text} ${second.text}`, byName)!, line: second }
      : knownName(first.text, byName) ? { candidates: knownName(first.text, byName)!, line: first } : null;
    if (!named) continue;
    const { candidates, line } = named;
    // The box is the column under the name and ends where the column breaks: text further
    // down (chat, inventory, another window) is not part of this piece.
    const box: ReadLine[] = [];
    let bottom = line.y + line.h;
    const lineHeight = Math.max(10, line.h * 0.8);
    for (const other of sorted.filter(entry => entry.y > line.y && entry.x >= first.x - 20 && entry.x <= first.x + 320)) {
      // Under the name the game draws the icon and the sockets: the first gap can be large.
      if (other.y - bottom > (box.length ? lineHeight * 6 : 140)) break;
      box.push(other);
      bottom = Math.max(bottom, other.y + other.h);
    }
    const levelText = box.map(other => /^\d{1,3}$/.exec(other.text.trim())?.[0]).find(Boolean);
    const level = levelText ? Number(levelText) : undefined;
    const pick = candidates.filter(item => item.quality === undefined || item.quality === quality)
      .sort((a, b) => Math.abs(a.level - (level ?? a.level)) - Math.abs(b.level - (level ?? b.level)))[0];
    if (!pick) continue;
    const slot = pick.slot_ids[0];
    const shardLines = box.filter(other => other.tint === 'orange').map(other => cleanOcr(other.text));
    const read = shardLines.map(text => {
      const folded = fold(text);
      const shard = [...shards].sort((a, b) => b.label.length - a.label.length)
        .find(entry => folded.endsWith(fold(entry.label)));
      if (!shard) return undefined;
      // The number right before the stat name; the OCR may add junk in front («9) 19 …»).
      const value = Number(/(\d+)\s*$/.exec(folded.slice(0, -fold(shard.label).length).trim())?.[1] ?? NaN);
      if (!Number.isFinite(value)) return undefined;
      const shardLevel = Array.from({ length: 11 }, (_, i) => i + 1).find(lv => valueOf(shard.id, lv, slot) === value);
      return shardLevel ? { shard, level: shardLevel } : undefined;
    });
    const colors = sockets.filter((color): color is 1 | 2 | 3 | 4 => color >= 1 && color <= 4).slice(0, 4);
    // Shards fill sockets in order; with no colours seen, each shard tells its own colour.
    const filled: ReadSocket[] = (colors.length ? colors : read.map(entry => entry?.shard.color ?? 4))
      .map((color, i) => {
        const entry = read[i];
        return entry && (color === 4 || color === entry.shard.color)
          ? { color: color as ReadSocket['color'], shard: entry.shard.id, level: entry.level }
          : { color: color as ReadSocket['color'] };
      });
    return { itemId: pick.item_id, name: pick.name, level: pick.level, slot, sockets: filled, shardLines };
  }
  return null;
}

/**
 * True when the read shows an item box (a rarity word on its own line) even if the item was
 * not recognised. Most reads are the mouse resting on the map: those must stay silent.
 */
export function looksLikeItemBox(lines: ReadLine[]): boolean {
  return lines.some(line => rarityOf(line.text) !== undefined);
}

export type ReaderMiss = { at: number; lines: string[]; sockets: number[] };
const missKey = 'elioscope.reader-miss';

/** Item boxes read but not recognised, newest first: what the OCR saw, kept on this PC to fix the reader. */
export function storedReaderMisses(): ReaderMiss[] {
  try {
    const value = JSON.parse(localStorage.getItem(missKey) ?? '[]') as ReaderMiss[];
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export function storeReaderMiss(lines: ReadLine[], sockets: number[], at = Date.now()): ReaderMiss[] {
  const miss = { at, lines: [...lines].sort((a, b) => a.y - b.y).map(line => line.tint ? `${line.text} [${line.tint}]` : line.text), sockets };
  const next = [miss, ...storedReaderMisses()].slice(0, 5);
  localStorage.setItem(missKey, JSON.stringify(next));
  return next;
}

const itemKey = 'elioscope.item-read';

export function storedItemReads(): ReadItem[] {
  try {
    const value = JSON.parse(localStorage.getItem(itemKey) ?? '[]') as ReadItem[];
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

/** Keeps the last reads, one per item, newest first. */
export function storeItemRead(read: ReadItem): ReadItem[] {
  const next = [read, ...storedItemReads().filter(entry => entry.itemId !== read.itemId)].slice(0, 16);
  localStorage.setItem(itemKey, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent('elioscope:item-read', { detail: read }));
  return next;
}

export function forgetItemRead(itemId: number): ReadItem[] {
  const next = storedItemReads().filter(entry => entry.itemId !== itemId);
  localStorage.setItem(itemKey, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent('elioscope:item-read'));
  return next;
}
