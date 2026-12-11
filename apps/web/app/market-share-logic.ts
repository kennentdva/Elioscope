/**
 * Market prices shared between players of one Wakfu server (supabase/migrations/003):
 * what a scan sends, and how a price from the community meets the player's own.
 */
import type { MarketInfo } from './market-scan-logic.ts';

/**
 * The server name as the database expects it: lower case, no accents, single spaces. Null for
 * the placeholder «Servidor» or anything that is not a name: better not to share than to file
 * prices under the wrong server.
 */
export function normalizeServer(name: string | undefined): string | null {
  const plain = (name ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!plain || plain === 'servidor' || plain.length > 24 || !/^[a-z]/.test(plain)) return null;
  return plain;
}

export type MarketReport = { server: string; item_id: number; kamas: number; sockets: number[]; sublimation: boolean; seen_at: string };

/** One report per piece of a page: its cheapest offer, with that offer's sockets. */
export function reportsFromPage(server: string, rows: { itemId: number; kamas: number; sockets: number[]; sublimation: boolean }[], at: number): MarketReport[] {
  const cheapest = new Map<number, (typeof rows)[number]>();
  for (const row of rows) {
    if (!Number.isSafeInteger(row.kamas) || row.kamas <= 0) continue;
    const old = cheapest.get(row.itemId);
    if (!old || row.kamas < old.kamas) cheapest.set(row.itemId, row);
  }
  const seen_at = new Date(at).toISOString();
  return [...cheapest.values()].map(row => ({ server, item_id: row.itemId, kamas: row.kamas, sockets: row.sockets.slice(0, 4), sublimation: row.sublimation, seen_at }));
}

const ONE_DAY_MS = 24 * 3_600_000;

/** A piece's price as the community summary gives it (`market_latest`). */
export type CommunityPrice = { kamas: number; sockets: number[]; sublimation: boolean; at: number; installs: number };
export type SourcedMarket = MarketInfo & { source: 'me' | 'community'; installs?: number };

/**
 * The player's own scan and the community's price of one piece: the newer one wins, so a
 * piece someone else scanned an hour ago beats the player's scan of last week. The player's
 * own offers (with sockets) stay when theirs is the newer price. A community price seen by a
 * single install only wins over an own price older than a day.
 */
export function pickMarket(own: MarketInfo | undefined, community: CommunityPrice | undefined): SourcedMarket | undefined {
  // Install ids are anonymous and free to make up: a price seen by a single install does not
  // outvote the player's own price of the last day.
  const ownIsFresh = own !== undefined && community !== undefined && community.at - own.at < ONE_DAY_MS;
  const trusted = community !== undefined && (community.installs >= 2 || !ownIsFresh);
  if (community && trusted && (!own || community.at > own.at)) {
    return { kamas: community.kamas, at: community.at, source: 'community', installs: community.installs,
      offers: [{ kamas: community.kamas, sockets: community.sockets, sublimation: community.sublimation, at: community.at }] };
  }
  return own && { ...own, source: 'me' };
}

/**
 * Supabase returns at most 1000 rows per request: a server with more priced pieces lost the
 * rest without a word. Reads page after page until a short one; null if any page fails.
 */
export async function readAllPages<T>(readPage: (from: number, to: number) => Promise<T[] | null>, pageSize = 1000, maxPages = 50): Promise<T[] | null> {
  const rows: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize;
    const chunk = await readPage(from, from + pageSize - 1);
    if (!chunk) return null;
    rows.push(...chunk);
    if (chunk.length < pageSize) break;
  }
  return rows;
}
