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

/** A piece's price as the community summary gives it (`market_latest`). */
export type CommunityPrice = { kamas: number; sockets: number[]; sublimation: boolean; at: number; installs: number };
export type SourcedMarket = MarketInfo & { source: 'me' | 'community'; installs?: number };

/**
 * The player's own scan and the community's price of one piece: the newer one wins, so a
 * piece someone else scanned an hour ago beats the player's scan of last week. The player's
 * own offers (with sockets) stay when theirs is the newer price.
 */
export function pickMarket(own: MarketInfo | undefined, community: CommunityPrice | undefined): SourcedMarket | undefined {
  if (community && (!own || community.at > own.at)) {
    return { kamas: community.kamas, at: community.at, source: 'community', installs: community.installs,
      offers: [{ kamas: community.kamas, sockets: community.sockets, sublimation: community.sublimation, at: community.at }] };
  }
  return own && { ...own, source: 'me' };
}
