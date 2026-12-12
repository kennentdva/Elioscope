/**
 * Reader mode: the desktop app reads (OCR) the text around the mouse while it rests over Wakfu.
 * This finds the game's spell box in those lines: its title is a known spell name, and the box
 * is the column of lines right under it.
 */
import type { PieceEnchantment } from './builder-data';
/** `elements`: the element icons after «73 Dominio» / «39 Resistencia» (0 fire, 1 water, 2 earth, 3 air). */
export type ReadLine = { text: string; x: number; y: number; w: number; h: number; tint?: string; elements?: number[] };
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

/**
 * A read spell laid out like the game's box: cost and range on top (the game draws their
 * icons, which the OCR turns into «@» or drops), then «Efectos» and «Condiciones», and the
 * description at the end. Lines the game wrapped are joined again: a line going on in
 * lowercase continues the one above. Header junk the OCR made of icons is left out.
 */
export type SpellLayout = { ap?: number; range?: string; header: string[]; effects: string[]; conditions: string[]; description?: string };

export function spellLayout(lines: string[]): SpellLayout {
  const layout: SpellLayout = { header: [], effects: [], conditions: [] };
  type Section = 'header' | 'effects' | 'conditions';
  let section: Section = 'header';
  // Only a box with sections has icons above them; a passive's text is all kept.
  const sectioned = lines.some(raw => /^efectos$/i.test(cleanOcr(raw)));
  const paragraphs: { section: Section; text: string }[] = [];
  for (const raw of lines) {
    const text = cleanOcr(raw);
    if (!text) continue;
    if (/^efectos$/i.test(text)) { section = 'effects'; continue; }
    if (/^condiciones$/i.test(text)) { section = 'conditions'; continue; }
    if (section === 'header') {
      const cost = /^coste\s+([0-9Il|]{1,2})\b/i.exec(text);
      if (cost) { layout.ap = Number(cost[1].replace(/[Il|]/g, '1')); continue; }
      const range = /^alcance\s+(\d{1,2})\s*[-–]\s*(\d{1,2})/i.exec(text);
      if (range) { layout.range = `${range[1]}-${range[2]}`; continue; }
      if (sectioned && text.length < 12) continue;
    }
    // «Daños ' : 69»: the element icon read as a mark.
    const line = text.replace(/^(Daños|Robo de vida|Cura)\s*[^\p{L}\d\s]*\s*:/u, '$1:').replace(/\s+:$/, ':');
    const last = paragraphs.at(-1);
    if (last && last.section === section && /^[a-zñáéíóú]/.test(line) && !/[:.]$/.test(last.text)) last.text += ` ${line}`;
    else paragraphs.push({ section, text: line });
  }
  for (const { section: at, text } of paragraphs) {
    if (at === 'header') layout.header.push(text);
    else if (at === 'effects') layout.effects.push(text);
    // The description is the long sentence at the end of the conditions.
    else if (text.length > 70 && /\.$/.test(text)) layout.description = layout.description ? `${layout.description} ${text}` : text;
    else layout.conditions.push(text);
  }
  return layout;
}

/**
 * Base damage of a spell from the effect lines of its box: the first «Daños: N» that does not
 * hang from a condition («Si el objetivo…:», «Cuando…:»). A heading like «Fuego (Niv. 2):» ends
 * the condition. Undefined when the spell only hurts under a condition: better empty than wrong.
 */
export function spellBaseDamage(effects: string[]): number | undefined {
  let conditional = false;
  for (const line of effects) {
    if (/:$/.test(line)) { conditional = /^(si|cuando|al|en caso|mientras)\b/i.test(line); continue; }
    const damage = /^daños:\s*(\d{1,3}(?:[.\s]\d{3})*|\d+)\b/i.exec(line);
    if (damage && !conditional) return Number(damage[1].replace(/[.\s]/g, ''));
  }
  return undefined;
}

/* ---------- Items: the game's box of a piece, with its shards ---------- */

export type KnownItem = { item_id: number; name: string; level: number; quality?: number; slot_ids: number[] };
export type ShardInfo = { id: number; label: string; color: 1 | 2 | 3 };
export type ReadSocket = { color: 1 | 2 | 3 | 4; shard?: number; level?: number };
export type ReadItem = { itemId: number; name: string; level: number; slot: number; sockets: ReadSocket[]; shardLines: string[]; sublimation?: { id: number; name: string }; averagePrice?: number;
  /** Elements chosen in the game for «Dominio/Resistencia de N elementos». */
  masteryElements?: number[]; resistanceElements?: number[] };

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
    // The tag's frame sticks to the word («fpicóJ», «*líticóJ»): two slips on the longer ones.
    const slips = name.length >= 5 ? 2 : 1;
    if (word.startsWith(name.slice(0, Math.max(4, name.length - 1))) || editDistance(word, name, slips) <= slips) return quality;
  }
  return undefined;
}

// «rn» for «m» is the Windows OCR's commonest slip on the game font («Anillo rnnívoro»):
// both sides are compared with it undone, so it costs nothing next to «Anillo kanívoro».
const nameKey = (text: string) => fold(text).replace(/[^a-z0-9ñ' ]/g, ' ').replace(/\s+/g, ' ').trim().replace(/rn/g, 'm');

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
  sublimations: { id: number; name: string }[] = [],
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
      const amount = folded.slice(0, -fold(shard.label).length).trim()
        // Windows OCR reads the last zero as «C)» on some orange resistance lines.
        .replace(/(?<=\d)c$/, '0');
      const value = Number(/(\d+)\s*$/.exec(amount)?.[1] ?? NaN);
      if (!Number.isFinite(value)) return undefined;
      const shardLevel = Array.from({ length: 11 }, (_, i) => i + 1).find(lv => valueOf(shard.id, lv, slot) === value);
      return shardLevel ? { shard, level: shardLevel } : undefined;
    });
    const colors = sockets.filter((color): color is 1 | 2 | 3 | 4 => color >= 1 && color <= 4).slice(0, 4);
    // With no colours seen, each shard tells its own colour.
    const filled: ReadSocket[] = (colors.length ? colors : read.map(entry => entry?.shard.color ?? 4))
      .map(color => ({ color: color as ReadSocket['color'] }));
    // The game lists shards in socket order but writes nothing for an empty socket: each shard
    // goes to the next socket of its colour (or any-colour), skipping the empty ones before it
    // («Cetwo del Wey»: red, red, empty blue, red). A line not understood still takes a socket.
    let next = 0;
    for (const entry of read) {
      if (!entry) { next++; continue; }
      const at = filled.findIndex((socket, i) => i >= next && (socket.color === 4 || socket.color === entry.shard.color));
      if (at < 0) continue;
      filled[at] = { ...filled[at], shard: entry.shard.id, level: entry.level };
      next = at + 1;
    }
    const sublimation = sublimationOf(box, sublimations);
    const averagePrice = box.map(other => averagePriceOf(other.text)).find(price => price !== undefined);
    // Only the base lines (not the orange shard ones) carry the «de N elementos» stats.
    const chosen = (word: RegExp) => box.find(other => !other.tint && other.elements?.length && word.test(fold(other.text)))?.elements;
    const masteryElements = chosen(/\bdominio\b(?!\s+[a-z]{3})/);
    const resistanceElements = chosen(/\bresistencia\b(?!\s+[a-z]{3})/);
    return { itemId: pick.item_id, name: pick.name, level: pick.level, slot, sockets: filled, shardLines,
      ...(sublimation ? { sublimation } : {}), ...(averagePrice ? { averagePrice } : {}),
      ...(masteryElements ? { masteryElements } : {}), ...(resistanceElements ? { resistanceElements } : {}) };
  }
  return null;
}

/**
 * The sublimation the game writes under the price («Ruina cíclica II», «Longitud III»), before
 * «Efectos». The OCR adds the stack count after it («6 y:»): the longest known name that the
 * line starts with, ending on a word break, so «Longitud III» is not taken for «Longitud II».
 */
function sublimationOf(box: ReadLine[], sublimations: { id: number; name: string }[]) {
  const named = [...sublimations].map(sub => ({ sub, key: nameKey(sub.name) })).sort((a, b) => b.key.length - a.key.length);
  for (const entry of box) {
    const text = nameKey(cleanOcr(entry.text));
    if (/^efectos\b/.test(text)) break;
    const hit = named.find(({ key }) => text === key || text.startsWith(`${key} `));
    if (hit) return { id: hit.sub.id, name: hit.sub.name };
  }
  return undefined;
}

/**
 * The piece's enchantment after equipping a read: the sockets and sublimation the game showed
 * replace the ones in the build; what the read did not see (a relic's special sublimation,
 * whose name the box does not write) stays.
 */
export function readEnchantment(current: PieceEnchantment | undefined, read: Pick<ReadItem, 'sockets' | 'sublimation' | 'masteryElements' | 'resistanceElements'>): PieceEnchantment {
  return {
    ...current,
    sockets: read.sockets.length ? read.sockets : current?.sockets ?? [],
    ...(read.sublimation ? { sublimation: read.sublimation.id } : {}),
    ...(read.masteryElements ? { masteryElements: [...read.masteryElements].sort() } : {}),
    ...(read.resistanceElements ? { resistanceElements: [...read.resistanceElements].sort() } : {}),
  };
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
export function storeItemRead(read: ReadItem, at = Date.now()): ReadItem[] {
  const next = [read, ...storedItemReads().filter(entry => entry.itemId !== read.itemId)].slice(0, 16);
  localStorage.setItem(itemKey, JSON.stringify(next));
  if (read.averagePrice) localStorage.setItem(priceKey, JSON.stringify({ ...storedAveragePrices(), [read.itemId]: { kamas: read.averagePrice, at } }));
  window.dispatchEvent(new CustomEvent('elioscope:item-read', { detail: read }));
  return next;
}

/**
 * «Precio medio: 25.327 k» in the game's item box: the market's average price as the game
 * shows it. The OCR reads «Precio» as «Precto» at times; «indisponible» means no sales.
 */
export function averagePriceOf(text: string): number | undefined {
  const match = /^prec\w*\s+medio\s*:?\s*([\d][\d.,\s]*)\s*k?\s*$/i.exec(cleanOcr(text));
  if (!match) return undefined;
  const kamas = Number(match[1].replace(/[.,\s]/g, ''));
  return Number.isSafeInteger(kamas) && kamas > 0 ? kamas : undefined;
}

const priceKey = 'elioscope.average-prices';
export type AveragePrices = Record<number, { kamas: number; at: number }>;

/** Average prices seen in the game's item boxes with the reader, per item: kept on this PC. */
export function storedAveragePrices(): AveragePrices {
  try {
    const value = JSON.parse(localStorage.getItem(priceKey) ?? '{}') as AveragePrices;
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

export function forgetItemRead(itemId: number): ReadItem[] {
  const next = storedItemReads().filter(entry => entry.itemId !== itemId);
  localStorage.setItem(itemKey, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent('elioscope:item-read'));
  return next;
}
