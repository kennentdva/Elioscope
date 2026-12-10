import type { Movement } from './builder-data.ts';
import type { ParsedMarketRow } from './market-ocr-logic.ts';

export type Quote = { at: number; quantity: number; total: number };
export type ItemQuotes = { single?: Quote; lot?: Quote };
export type MarketScanReport = {
  started: number; updated: number; server: string | null;
  pages: number; totalPages: number; missing: string;
  rows: number; unknown: number; ambiguous: number; invalid: number;
  quotes: Record<number, ItemQuotes>;
};
export type OwnListing = Quote & { id: string; itemId: number; server: string | null };

export function marketView(lines: { text: string }[]): 'own-sales' | 'own-buys' | 'public-buys' | 'other' {
  const text = lines.map(line => line.text).join(' ').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (/poner en venta un objeto/.test(text)) return 'own-sales';
  if (/crear una oferta de compra/.test(text) || /tiempo restante/.test(text)) return 'own-buys';
  if (/las que puedo/.test(text)) return 'public-buys';
  return 'other';
}

function positiveInteger(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function makeListing(itemId: number, quantity: number, total: number, at: number, server: string | null, id: string): OwnListing {
  if (![itemId, quantity, total, at].every(positiveInteger)) throw new Error('Elige una pieza y escribe una cantidad y un precio total válidos.');
  return { id, itemId, quantity, total, at, server };
}

export function collectQuotes(previous: Record<number, ItemQuotes>, rows: ParsedMarketRow[], at: number) {
  const quotes = { ...previous };
  let invalid = 0;
  for (const row of rows) {
    const id = row.matchedItem?.id;
    if (!positiveInteger(id)) continue;
    if (!positiveInteger(row.quantity) || !positiveInteger(row.price)) { invalid++; continue; }
    const kind = row.quantity === 1 ? 'single' : 'lot';
    const current = quotes[id]?.[kind];
    if (!current || row.price / row.quantity < current.total / current.quantity) {
      quotes[id] = { ...quotes[id], [kind]: { quantity: row.quantity, total: row.price, at } };
    }
  }
  return { quotes, invalid };
}

export type PriceHistoryRow = Quote & { id: string; source: 'Compra' | 'Venta' | 'Anuncio propio' | 'Oferta individual' | 'Lote observado' };

export function priceHistory(itemId: number, server: string | null, scans: MarketScanReport[], listings: OwnListing[], records: Movement[]): PriceHistoryRow[] {
  const rows: PriceHistoryRow[] = [];
  for (const record of records) {
    if ((record.kind === 'purchase' || record.kind === 'sale') && record.item_id === itemId) {
      rows.push({ id: record.id, at: record.occurred_at, quantity: record.quantity, total: record.kamas,
        source: record.kind === 'purchase' ? 'Compra' : 'Venta' });
    }
  }
  for (const listing of listings) {
    if (listing.itemId === itemId && listing.server === server) rows.push({ ...listing, source: 'Anuncio propio' });
  }
  for (const scan of scans) {
    if (scan.server !== server) continue;
    const quote = scan.quotes[itemId];
    if (quote?.single) rows.push({ ...quote.single, id: `single:${scan.started}`, source: 'Oferta individual' });
    if (quote?.lot) rows.push({ ...quote.lot, id: `lot:${scan.started}`, source: 'Lote observado' });
  }
  return rows.sort((a, b) => b.at - a.at);
}
