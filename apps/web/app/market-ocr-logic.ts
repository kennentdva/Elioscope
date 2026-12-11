import type { MarketItem, OcrCapture, OcrWord } from './builder-data.ts';
import { normalizeSearch } from './professions-logic.ts';

export type MarketColumnKey = 'date' | 'name' | 'level' | 'enchant' | 'quantity' | 'price';

export type MarketRowWarning =
  | 'date_needs_review'
  | 'no_time_in_history'
  | 'price_needs_review'
  | 'quantity_needs_review'
  | 'item_fuzzy_match'
  | 'item_needs_review';

export type ParsedMarketRow = {
  rowIndex: number;
  rawDate: string;
  dateIso: string | null;
  rawName: string;
  matchedItem: MarketItem | null;
  matchConfidence: 'exact' | 'fuzzy' | 'none';
  rawLevel: string;
  rawEnchant: string;
  rawQuantity: string;
  quantity: number | null;
  rawPrice: string;
  price: number | null;
  warnings: MarketRowWarning[];
  saleStatus?: 'sold' | 'unsold';
  /** Vertical centre of the row on screen, to match the socket marks. */
  y?: number;
};

export type ParsedMarketCapture = {
  headerDetected: boolean;
  columns: MarketColumnKey[];
  detectedFilter: 'sold' | 'all' | 'unsold' | null;
  rows: ParsedMarketRow[];
  fallbackLines: string[];
};

const HEADER_ALIASES: Record<string, MarketColumnKey> = {
  fecha: 'date',
  date: 'date',
  nombre: 'name',
  name: 'name',
  nom: 'name',
  nivel: 'level',
  nv: 'level',
  niv: 'level',
  lvl: 'level',
  level: 'level',
  niveau: 'level',
  encantamiento: 'enchant',
  encant: 'enchant',
  enchantment: 'enchant',
  enchantement: 'enchant',
  cantidad: 'quantity',
  cant: 'quantity',
  quantity: 'quantity',
  quantite: 'quantity',
  precio: 'price',
  price: 'price',
  prix: 'price',
};

function normalizeHeaderWord(text: string): MarketColumnKey | undefined {
  const clean = normalizeSearch(text).replace(/[^a-z]/g, '');
  return HEADER_ALIASES[clean];
}

export function parseColumnPrice(text: string): number | null {
  const cleaned = text
    .trim()
    .replace(/\s*(?:kamas?|§|k)$/i, '')
    .trim();
  if (!cleaned) return null;
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)$/.test(cleaned)) {
    return null;
  }
  const value = Number(cleaned.replace(/[. \u00a0\u202f]/g, ''));
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function parseColumnQuantity(text: string): number | null {
  const cleaned = text.trim().replace(/^[x×]\s*/i, '').trim();
  if (!cleaned) return null;
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)$/.test(cleaned)) {
    return null;
  }
  const value = Number(cleaned.replace(/[. \u00a0\u202f]/g, ''));
  return Number.isInteger(value) && value >= 1 && value <= 4_294_967_295 ? value : null;
}

export function parseColumnDate(text: string): string | null {
  const cleaned = text.trim().replace(/\s+/g, '');
  if (!cleaned) return null;

  let year: number;
  let month: number;
  let day: number;

  const dmy = cleaned.match(/^(\d{2})[/.-](\d{2})[/.-](\d{4})$/);
  const ymd = cleaned.match(/^(\d{4})[/.-](\d{2})[/.-](\d{2})$/);

  if (dmy) {
    day = Number(dmy[1]);
    month = Number(dmy[2]);
    year = Number(dmy[3]);
  } else if (ymd) {
    year = Number(ymd[1]);
    month = Number(ymd[2]);
    day = Number(ymd[3]);
  } else {
    return null;
  }

  if (year < 2010 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const iso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const check = new Date(`${iso}T00:00:00Z`);
  if (!Number.isFinite(check.getTime()) || check.toISOString().slice(0, 10) !== iso) {
    return null;
  }
  return iso;
}

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return false;
    if (a.length > b.length) i += 1;
    else if (b.length > a.length) j += 1;
    else {
      i += 1;
      j += 1;
    }
  }
  if (i < a.length || j < b.length) edits += 1;
  return edits <= 1;
}

/** Normalizes OCR dashes (en-dash/em-dash/hyphen) and surrounding spacing so 2-line names like «Archiemblema – Patkilla el Caballero» match reliably. */
function normalizeMarketName(value: string): string {
  return normalizeSearch(value)
    .replace(/\s*[–—-]\s*/g, ' - ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchMarketItem(
  rawName: string,
  normalizedIndex: { item: MarketItem; norm: string }[],
  exactMap: Map<string, MarketItem[]>,
  level?: number | null,
): { item: MarketItem | null; confidence: 'exact' | 'fuzzy' | 'none' } {
  const norm = normalizeMarketName(rawName);
  if (!norm || norm.length < 2) return { item: null, confidence: 'none' };

  let exact = exactMap.get(norm);
  // Same name at several levels (Corona susurrona 110 and 200): the «Niv.» column decides.
  if (exact && exact.length > 1 && level) {
    const sameLevel = exact.filter(item => item.level === level);
    if (sameLevel.length >= 1) exact = sameLevel;
  }
  if (exact && exact.length === 1) {
    return { item: exact[0], confidence: 'exact' };
  }
  if (exact && exact.length > 1) {
    // Multiple items share the exact same name (e.g. rarity variants): keep lowest ID but flag for review.
    return { item: exact[0], confidence: 'fuzzy' };
  }

  if (norm.length >= 6) {
    const fuzzyHits: MarketItem[] = [];
    for (const entry of normalizedIndex) {
      if (editDistanceAtMostOne(norm, entry.norm)) {
        fuzzyHits.push(entry.item);
        if (fuzzyHits.length > 1) break;
      }
    }
    if (fuzzyHits.length === 1) {
      return { item: fuzzyHits[0], confidence: 'fuzzy' };
    }
    // The OCR cut the end of the name («Cintolgaz» for «Cintolgazán»): the only piece of that
    // level whose name starts so. Without a level, too many names share a start to guess.
    if (level) {
      const starts = normalizedIndex.filter(entry => entry.item.level === level && entry.norm.startsWith(norm));
      if (starts.length === 1) return { item: starts[0].item, confidence: 'fuzzy' };
    }
  }

  return { item: null, confidence: 'none' };
}

type HeaderAnchor = { key: MarketColumnKey; word: OcrWord };

function detectHeaderBand(words: OcrWord[]): HeaderAnchor[] | null {
  const candidates: HeaderAnchor[] = [];
  for (const word of words) {
    const key = normalizeHeaderWord(word.text);
    if (key) candidates.push({ key, word });
  }
  if (candidates.length < 3) return null;

  let bestBand: HeaderAnchor[] | null = null;
  for (const seed of candidates) {
    const seedCy = seed.word.y + seed.word.h / 2;
    const band = new Map<MarketColumnKey, HeaderAnchor>();
    for (const cand of candidates) {
      const cy = cand.word.y + cand.word.h / 2;
      const tolerance = Math.max(10, Math.max(seed.word.h, cand.word.h) * 0.9);
      if (Math.abs(cy - seedCy) <= tolerance && !band.has(cand.key)) {
        band.set(cand.key, cand);
      }
    }
    if (band.size >= 3 && band.has('name') && (band.has('price') || band.has('quantity'))) {
      if (!bestBand || band.size > bestBand.length) {
        bestBand = [...band.values()].sort((a, b) => a.word.x - b.word.x);
      }
    }
  }
  return bestBand;
}

function detectFilterHint(words: OcrWord[], headerTopY: number): 'sold' | 'all' | 'unsold' | null {
  const above = words
    .filter(word => word.y + word.h <= headerTopY + 4)
    .map(word => normalizeSearch(word.text));
  const joined = above.join(' ');
  if (joined.includes('no vendidos') || joined.includes('no vendido')) return 'unsold';
  if (joined.includes('vendidos') || joined.includes('sold')) return 'sold';
  if (above.includes('todos') || above.includes('all')) return 'all';
  return null;
}

/**
 * Unit prices from a read of the Mercadillo's «Buscar» list (offers on sale): the cheapest
 * offer per item. Rows whose item or price still need review are left out.
 */
export function listingUnitPrices(rows: ParsedMarketRow[]): { itemId: number; name: string; unit: number }[] {
  const best = new Map<number, { itemId: number; name: string; unit: number }>();
  for (const row of rows) {
    if (!row.matchedItem || row.matchConfidence === 'none' || !row.price || !row.quantity) continue;
    if (row.warnings.some(code => code === 'price_needs_review' || code === 'quantity_needs_review' || code === 'item_needs_review')) continue;
    const unit = Math.round(row.price / row.quantity);
    const known = best.get(row.matchedItem.id);
    if (!known || unit < known.unit) best.set(row.matchedItem.id, { itemId: row.matchedItem.id, name: row.matchedItem.name, unit });
  }
  return [...best.values()];
}

export function parseMarketOcrCapture(
  capture: OcrCapture,
  items: MarketItem[],
): ParsedMarketCapture {
  const fallbackLines = capture.lines.map(line => line.text).filter(text => text.trim().length > 0);
  const allWords = capture.lines.flatMap(line => line.words);
  const header = detectHeaderBand(allWords);

  if (!header) {
    return {
      headerDetected: false,
      columns: [],
      detectedFilter: null,
      rows: [],
      fallbackLines,
    };
  }

  const headerTopY = Math.min(...header.map(h => h.word.y));
  const headerBottomY = Math.max(...header.map(h => h.word.y + h.word.h));
  const avgHeaderH = header.reduce((sum, h) => sum + h.word.h, 0) / header.length;
  const detectedFilter = detectFilterHint(allWords, headerTopY);

  // Build horizontal column spans using midpoints between neighboring headers.
  const firstHeader = header[0].word;
  const lastHeader = header[header.length - 1].word;
  // Only a little to the left of the first header: further out sits the Mercadillo's
  // type list (its ˅ arrows were read as rows).
  const tableLeft = Math.max(0, firstHeader.x - 30);
  const tableRight = capture.width > 0
    ? Math.min(capture.width, lastHeader.x + lastHeader.w + 180)
    : lastHeader.x + lastHeader.w + 180;

  const columnSpans = header.map((anchor, idx) => {
    const left = idx === 0
      ? tableLeft
      : (header[idx - 1].word.x + header[idx - 1].word.w + anchor.word.x) / 2;
    // Names are left-aligned and can run long («Amuleto de mago imperial»): the name
    // column reaches the next header. Numbers are right-aligned: split at the midpoint.
    const right = idx === header.length - 1
      ? tableRight
      : anchor.key === 'name'
        ? header[idx + 1].word.x - 4
        : (anchor.word.x + anchor.word.w + header[idx + 1].word.x) / 2;
    return { key: anchor.key, left, right };
  });

  const bodyWords = allWords
    .filter(word => {
      const cx = word.x + word.w / 2;
      return word.y >= headerBottomY - 2 && cx >= tableLeft && cx <= tableRight;
    })
    .sort((a, b) => (a.y + a.h / 2) - (b.y + b.h / 2) || a.x - b.x);

  const rowTolerance = Math.max(10, avgHeaderH * 0.75);
  const clusters: { meanCy: number; words: OcrWord[] }[] = [];
  for (const word of bodyWords) {
    const cy = word.y + word.h / 2;
    const last = clusters.at(-1);
    if (last && Math.abs(cy - last.meanCy) <= rowTolerance) {
      last.words.push(word);
      last.meanCy = last.words.reduce((sum, w) => sum + w.y + w.h / 2, 0) / last.words.length;
    } else {
      clusters.push({ meanCy: cy, words: [word] });
    }
  }

  const normalizedIndex = items.map(item => ({ item, norm: normalizeMarketName(item.name) }));
  const exactMap = new Map<string, MarketItem[]>();
  for (const entry of normalizedIndex) {
    const list = exactMap.get(entry.norm) ?? [];
    list.push(entry.item);
    exactMap.set(entry.norm, list);
  }

  // A long name wraps onto a second line (~21 px under the first at 1080p) with the level,
  // quantity and price between both: that line alone forms a cluster with nothing but name
  // words. It belongs to the nearest row next to it, not to a row of its own.
  const nameSpan = columnSpans.find(col => col.key === 'name');
  const onlyName = (cluster: (typeof clusters)[number]) => nameSpan !== undefined && cluster.words.every(word => {
    const cx = word.x + word.w / 2;
    return cx >= nameSpan.left && cx < nameSpan.right;
  });
  const wrapGap = Math.max(32, avgHeaderH * 2.4);
  for (let i = 0; i < clusters.length; i++) {
    if (!onlyName(clusters[i])) continue;
    const near = [i - 1, i + 1]
      .filter(j => j >= 0 && j < clusters.length && !onlyName(clusters[j]) && Math.abs(clusters[j].meanCy - clusters[i].meanCy) <= wrapGap)
      .sort((a, b) => Math.abs(clusters[a].meanCy - clusters[i].meanCy) - Math.abs(clusters[b].meanCy - clusters[i].meanCy))[0];
    if (near === undefined) continue;
    clusters[near].words.push(...clusters[i].words);
    clusters.splice(i, 1);
    i--;
  }

  const rows: ParsedMarketRow[] = [];
  for (const cluster of clusters) {
    const byCol: Record<MarketColumnKey, OcrWord[]> = {
      date: [],
      name: [],
      level: [],
      enchant: [],
      quantity: [],
      price: [],
    };
    for (const word of cluster.words) {
      const cx = word.x + word.w / 2;
      const span = columnSpans.find(col => cx >= col.left && cx < col.right) ?? columnSpans.at(-1)!;
      byCol[span.key].push(word);
    }
    // Reading order: line by line (a wrapped name), then left to right.
    const joinCol = (key: MarketColumnKey) =>
      byCol[key]
        .sort((a, b) => (Math.abs(a.y - b.y) > Math.max(a.h, b.h) * 0.6 ? a.y - b.y : 0) || a.x - b.x)
        .map(word => word.text.trim())
        .join(' ')
        .trim();

    const rawDate = joinCol('date');
    const nameColumn = joinCol('name');
    const saleStatus = header.some(h => h.key === 'date')
      ? /\bno vendido\b/.test(normalizeSearch(nameColumn)) ? 'unsold'
        : /\bvendido\b/.test(normalizeSearch(nameColumn)) ? 'sold' : undefined
      : undefined;
    const rawName = saleStatus ? nameColumn.replace(/\s+(?:no\s+)?vendido\b\s*$/i, '') : nameColumn;
    const rawLevel = joinCol('level');
    const rawEnchant = joinCol('enchant');
    const rawQuantity = joinCol('quantity');
    const rawPrice = joinCol('price');

    // Skip noise/pagination rows that lack an item name and numeric fields.
    const price = parseColumnPrice(rawPrice);
    const quantity = parseColumnQuantity(rawQuantity);
    if (!rawName && price === null && quantity === null) continue;
    if (!rawName && /^\d+\s*\/\s*\d+$/.test(`${rawQuantity} ${rawPrice}`.trim())) continue;
    // Footer: kamas balance and «Página 1/1.645».
    if (/\b(?:pagina|page)\b/.test(normalizeSearch(`${rawName} ${rawQuantity} ${rawPrice}`))) continue;
    // A stray mark (arrow, icon read as a letter) is not an item.
    if (normalizeSearch(rawName).replace(/[^a-z]/g, '').length < 3 && price === null) continue;

    const dateIso = parseColumnDate(rawDate);
    const levelNumber = /^\d{1,3}$/.test(rawLevel) ? Number(rawLevel) : null;
    const matched = matchMarketItem(rawName, normalizedIndex, exactMap, levelNumber);
    const warnings: MarketRowWarning[] = [];

    if (dateIso) warnings.push('no_time_in_history');
    else if (header.some(h => h.key === 'date')) warnings.push('date_needs_review');

    if (price === null && header.some(h => h.key === 'price')) warnings.push('price_needs_review');
    if (quantity === null && header.some(h => h.key === 'quantity')) warnings.push('quantity_needs_review');
    if (matched.confidence === 'fuzzy') warnings.push('item_fuzzy_match');
    if (matched.confidence === 'none') warnings.push('item_needs_review');

    rows.push({
      rowIndex: rows.length + 1,
      rawDate,
      dateIso,
      rawName,
      matchedItem: matched.item,
      matchConfidence: matched.confidence,
      rawLevel,
      rawEnchant,
      rawQuantity,
      quantity,
      rawPrice,
      price,
      warnings,
      ...(saleStatus ? { saleStatus } : {}),
      y: Math.round(cluster.meanCy),
    });
  }

  return {
    headerDetected: true,
    columns: header.map(h => h.key),
    detectedFilter,
    rows,
    fallbackLines,
  };
}
