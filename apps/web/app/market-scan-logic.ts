/**
 * Market scan: the desktop app reads the Mercadillo's list each time the player turns a page
 * (`market:page`). This keeps the cheapest offer per item, dated, without counting a page
 * twice. Prices stay on this PC.
 */
import type { ParsedMarketRow } from './market-ocr-logic.ts';
import type { OcrMark } from './builder-data.ts';
import { listingUnitPrices } from './market-ocr-logic.ts';

export type ScanPrices = Record<number, { kamas: number; at: number }>;

/** «Página 3/1.645» in the list's footer (OCR spacing and accents vary; «I» or «l» for 1). */
export function pageOf(lines: string[]): { page: number; pages: number } | null {
  const digits = (text: string) => Number(text.replace(/[Il|]/g, '1').replace(/\./g, ''));
  for (const line of lines) {
    const match = /p[aá]g[i1l]na\s*([\dIl|][\dIl|.]*)\s*\/\s*([\dIl|][\dIl|.]*)/i.exec(line) ?? /\bpage\s*([\dIl|][\dIl|.]*)\s*\/\s*([\dIl|][\dIl|.]*)/i.exec(line);
    if (!match) continue;
    const page = digits(match[1]), pages = digits(match[2]);
    if (page >= 1 && pages >= page) return { page, pages };
  }
  return null;
}

/**
 * What makes a page that page: its rows (item, quantity, price). The mouse lighting a row,
 * or the same page read twice, gives the same key.
 */
export function pageKey(rows: ParsedMarketRow[]): string {
  return rows.map(row => `${row.matchedItem?.id ?? row.rawName}|${row.quantity ?? ''}|${row.price ?? ''}`).join(';');
}

/**
 * Adds a page's offers. Within one scan (`since`) the cheapest offer wins; a price from an
 * older scan is replaced, since the market moved since then.
 */
export function mergeScanPrices(store: ScanPrices, rows: ParsedMarketRow[], at: number, since: number): { prices: ScanPrices; added: number } {
  const prices = { ...store };
  let added = 0;
  for (const offer of listingUnitPrices(rows)) {
    const known = prices[offer.itemId];
    if (known && known.at >= since && known.kamas <= offer.unit) continue;
    if (!known || known.at < since) added++;
    prices[offer.itemId] = { kamas: offer.unit, at };
  }
  return { prices, added };
}

const storeKey = 'elioscope.market-prices';

export function storedScanPrices(): ScanPrices {
  try {
    const value = JSON.parse(localStorage.getItem(storeKey) ?? '{}') as ScanPrices;
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

export function saveScanPrices(prices: ScanPrices) {
  localStorage.setItem(storeKey, JSON.stringify(prices));
  window.dispatchEvent(new CustomEvent('elioscope:market-prices'));
}

/** Days since a price was seen, for «hace 9 días» next to old prices. */
export function priceAgeDays(at: number, now = Date.now()): number {
  return Math.max(0, Math.floor((now - at) / 86_400_000));
}

const rarityQuality: Record<string, number> = {
  comun: 0, inusual: 1, raro: 2, mitico: 3, legendario: 4, reliquia: 5, recuerdo: 6, epico: 7,
};
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * The rarities ticked in the Mercadillo's filter, from the chips above the list («Niv. 170
 * Legendario», «Épico», «Reliquia»): text above the «Precio» header.
 */
export function rarityFilterOf(capture: { lines: { text: string; words: { y: number }[] }[] }): number[] {
  const header = capture.lines.find(line => /^\W*(precio|price|prix)\b/i.test(line.text));
  if (!header?.words.length) return [];
  const top = header.words[0].y - 4;
  const found = new Set<number>();
  for (const line of capture.lines) {
    if (!line.words.length || line.words[0].y >= top) continue;
    for (const word of fold(line.text).split(/[^a-z]+/)) if (word in rarityQuality) found.add(rarityQuality[word]);
  }
  return [...found].sort();
}

/**
 * Which of the pieces sharing a name and level a row is: the only one, or the only one of a
 * rarity ticked in the filter. Null when still ambiguous: better no price than the price of
 * a Legendario saved on the Raro.
 */
export function pickVariant(variants: { id: number; quality?: number }[], filter: number[]): number | null {
  if (variants.length === 1) return variants[0].id;
  const ticked = variants.filter(variant => variant.quality !== undefined && filter.includes(variant.quality));
  return ticked.length === 1 ? ticked[0].id : null;
}

/**
 * One offer of the Mercadillo: price, sockets as shard icon codes (colour × 10, +1 when a
 * shard sits in it; colour 4 is the gold one that takes any shard) and the sublimation scroll.
 */
export type MarketOffer = { kamas: number; sockets: number[]; sublimation: boolean; at: number };
export type ScanOffers = Record<number, MarketOffer[]>;

/**
 * The cheapest offer that already brings a sublimation, when the build plans one on that piece.
 * The scan only sees the scroll icon, not which sublimation it is: the player checks it in the
 * game. Null when the build wants none or no offer has one.
 */
export function sublimationOffer(offers: MarketOffer[], wanted: boolean): MarketOffer | null {
  if (!wanted) return null;
  return offers.filter(offer => offer.sublimation).sort((a, b) => a.kamas - b.kamas)[0] ?? null;
}

/**
 * The marks of a row, left to right: the sockets, then (after a wider gap) the scroll.
 * On the 2026-12-09 capture sockets sit 7 px apart and the scroll 21 px after the last one.
 */
export function rowEnchant(rowY: number, marks: OcrMark[]): { sockets: number[]; sublimation: boolean } {
  const mine = marks.filter(mark => Math.abs(mark.y + mark.h / 2 - rowY) <= 15).sort((a, b) => a.x - b.x);
  const sockets: number[] = [];
  let sublimation = false;
  for (let i = 0; i < mine.length; i++) {
    const gap = i ? mine[i].x - (mine[i - 1].x + mine[i - 1].w) : 0;
    if ((i && gap > 14) || sockets.length === 4) { sublimation = mine[i].color === 4; break; }
    sockets.push(mine[i].color * 10 + (mine[i].full ? 1 : 0));
  }
  return { sockets, sublimation };
}

const offersKey = 'elioscope.market-offers';
const offersPerItem = 8;

/**
 * Adds a page's offers. An item seen again in this scan session drops what an older scan
 * said of it (those offers may be sold); the cheapest few are kept.
 */
export function mergeScanOffers(store: ScanOffers, rows: (ParsedMarketRow & { sockets?: number[]; sublimation?: boolean })[], at: number, since: number): ScanOffers {
  const next: ScanOffers = { ...store };
  for (const row of rows) {
    const id = row.matchedItem?.id;
    if (id === undefined || row.price === null || row.price <= 0 || (row.quantity ?? 1) !== 1) continue;
    const offer: MarketOffer = { kamas: row.price, sockets: row.sockets ?? [], sublimation: row.sublimation ?? false, at };
    const kept = (next[id] ?? []).filter(old => old.at >= since);
    if (!kept.some(old => old.kamas === offer.kamas && Boolean(old.sublimation) === offer.sublimation && old.sockets.join() === offer.sockets.join())) kept.push(offer);
    next[id] = kept.sort((a, b) => a.kamas - b.kamas).slice(0, offersPerItem);
  }
  return next;
}

export function storedScanOffers(): ScanOffers {
  try { return JSON.parse(localStorage.getItem(offersKey) ?? '{}') as ScanOffers; } catch { return {}; }
}
export function saveScanOffers(offers: ScanOffers) {
  localStorage.setItem(offersKey, JSON.stringify(offers));
}

export type RankedOffer = MarketOffer & { matched: number; missing: number; shards: number; unidentified: boolean; total: number };

/**
 * Offers of one piece by what they really cost: price plus each socket you would still
 * have to open or recolour. `wanted` are the colours you need (1 red, 2 green, 3 blue, 4 any);
 * a gold socket takes any shard. Shards already set are counted, not priced: their level
 * is not shown in the list. An offer with no sockets on a socketable piece (`wanted.length > 0`)
 * is unidentified in the Mercadillo («sin descubrir»): its final sockets are unknown.
 */
export function rankOffers(offers: MarketOffer[], wanted: number[], socketCost: number | null): RankedOffer[] {
  return offers.map(offer => {
    const free = offer.sockets.map(code => Math.floor(code / 10));
    let matched = 0;
    // Exact colours first, so a gold socket is saved for a colour nothing else fits.
    const need = [...wanted].sort((a, b) => (a === 4 ? 1 : 0) - (b === 4 ? 1 : 0));
    for (const colour of need) {
      let at = colour === 4 ? free.findIndex(c => c >= 0) : free.indexOf(colour);
      if (at < 0 && colour !== 4) at = free.indexOf(4);
      if (at >= 0) { matched++; free[at] = -1; }
    }
    const unidentified = offer.sockets.length === 0 && wanted.length > 0;
    const missing = wanted.length - matched;
    return { ...offer, matched, missing, shards: offer.sockets.filter(code => code % 10 === 1).length, unidentified, total: offer.kamas + missing * (socketCost ?? 0) };
  }).sort((a, b) => {
    // An offer that already fits has a known socket cost, even with no estimate.
    const pending = socketCost === null ? Number(a.missing > 0) - Number(b.missing > 0) : 0;
    return pending || a.total - b.total || a.missing - b.missing || b.shards - a.shards;
  });
}

/**
 * Compares the cheapest ready-to-use offer (`missing === 0`) against the cheapest raw offer so
 * the player can judge small absolute differences (e.g. +11.101 K) without entering a socket fee.
 */
export function compareOfferOptions(offers: MarketOffer[], wanted: number[], socketCost: number | null) {
  const ranked = rankOffers(offers, wanted, socketCost);
  const ready = wanted.length ? ranked.find(offer => offer.missing === 0) : undefined;
  const cheapest = ranked.length ? ranked.reduce((best, offer) => offer.kamas < best.kamas ? offer : best) : undefined;
  const premium = ready && cheapest && cheapest.missing > 0 ? Math.max(0, ready.kamas - cheapest.kamas) : 0;
  const perSocket = premium > 0 && cheapest && !cheapest.unidentified && cheapest.missing > 0
    ? Math.round(premium / cheapest.missing)
    : null;
  return { ranked, ready, cheapest, premium, perSocket };
}

const socketCostKey = 'elioscope.socket-cost';
export function storedSocketCost(): number | null {
  const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(socketCostKey);
  // Older versions stored "0" when the field was cleared.
  if (raw === 'free') return 0;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
}
export function saveSocketCost(kamas: number | null) {
  if (kamas === null) localStorage.removeItem(socketCostKey);
  else localStorage.setItem(socketCostKey, kamas === 0 ? 'free' : String(Math.round(kamas)));
}

const unavailableKey = 'elioscope.market-unavailable';
/** Pieces the player marked as not available on the Mercadillo right now. */
export function storedMarketUnavailable(): number[] {
  try {
    const raw = JSON.parse(typeof localStorage === 'undefined' ? '[]' : localStorage.getItem(unavailableKey) ?? '[]');
    return Array.isArray(raw) ? [...new Set(raw.filter((id): id is number => Number.isSafeInteger(id) && id > 0))] : [];
  } catch { return []; }
}
export function saveMarketUnavailable(ids: readonly number[]) {
  const clean = [...new Set(ids.filter(id => Number.isSafeInteger(id) && id > 0))].sort((a, b) => a - b);
  if (typeof localStorage !== 'undefined') localStorage.setItem(unavailableKey, JSON.stringify(clean));
}
export function toggleMarketUnavailable(ids: readonly number[], itemId: number): number[] {
  return ids.includes(itemId) ? ids.filter(id => id !== itemId) : [...ids, itemId];
}

/**
 * How much of the list is read: pages done out of the total, and the missing ones as short
 * ranges («2, 5–9, 12»), so the player knows where to go back. Complete when none is missing.
 */
export function scanCoverage(read: Iterable<number>, total: number, maxRanges = 6): { done: number; total: number; complete: boolean; missing: string } {
  const seen = new Set([...read].filter(page => page >= 1 && page <= total));
  const ranges: string[] = [];
  let count = 0;
  for (let page = 1; page <= total; page++) {
    if (seen.has(page)) continue;
    let end = page;
    while (end + 1 <= total && !seen.has(end + 1)) end++;
    count++;
    if (ranges.length < maxRanges) ranges.push(end > page ? `${page}–${end}` : String(page));
    page = end;
  }
  const missing = ranges.join(', ') + (count > maxRanges ? '…' : '');
  return { done: seen.size, total, complete: total > 0 && seen.size === total, missing };
}

export type SavedPriceRow = { id: number; name: string; kamas: number; at: number; offers: number; sockets: number[]; sublimation: boolean };

/**
 * Everything the scans saved, to look it up: one row per piece with its cheapest price, how
 * many offers were seen and the enchantments of one offer at that price. Filtered by name, accents ignored.
 */
export function savedPriceRows(prices: ScanPrices, offers: ScanOffers, nameOf: (id: number) => string | undefined, query = ''): SavedPriceRow[] {
  const want = fold(query.trim());
  return Object.entries(prices).flatMap(([key, price]) => {
    const id = Number(key);
    const name = nameOf(id) ?? `Objeto ${id}`;
    if (want && !fold(name).includes(want)) return [];
    const seen = offers[id] ?? [];
    const atPrice = seen.filter(offer => offer.kamas === price.kamas);
    const cheapest = atPrice.find(offer => offer.sublimation) ?? atPrice[0];
    return [{ id, name, kamas: price.kamas, at: price.at, offers: seen.length, sockets: cheapest?.sockets ?? [], sublimation: cheapest?.sublimation ?? false }];
  }).sort((a, b) => a.name.localeCompare(b.name, 'es') || a.kamas - b.kamas);
}

/** What the market says of one piece: cheapest price, when it was seen, and its offers. */
export type MarketInfo = { kamas: number; at: number; offers: MarketOffer[]; source?: 'me' | 'community'; installs?: number };

export function marketInfoOf(id: number, prices: ScanPrices, offers: ScanOffers): MarketInfo | undefined {
  const price = prices[id];
  return price ? { kamas: price.kamas, at: price.at, offers: offers[id] ?? [] } : undefined;
}

/**
 * When a price was seen, with the time: prices move during the day, so «hoy 21:40» says more
 * than «hoy». Older ones keep the date («hace 3 d · 06/12 18:02»).
 */
export function seenWhen(at: number, now = Date.now()): string {
  const day = (time: number) => { const d = new Date(time); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  const date = new Date(at);
  const hhmm = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  const days = Math.round((day(now) - day(at)) / 86_400_000);
  if (days <= 0) return `hoy ${hhmm}`;
  if (days === 1) return `ayer ${hhmm}`;
  return `hace ${days} d · ${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')} ${hhmm}`;
}
