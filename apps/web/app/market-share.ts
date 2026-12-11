'use client';

/**
 * Shares market prices with players of the same server and reads theirs back
 * (supabase/migrations/003_market_prices.sql). Its own opt-in, apart from the Comunidad one.
 */
import { communityReady, communityRequest, installId } from './community';
import { readAllPages, type CommunityPrice, type MarketReport } from './market-share-logic';

/**
 * Enabled: migration 003 (`market_reports`, `market_latest`, 10-min pg_cron refresh)
 * is applied in the Elioscope Supabase project (`ndqaptldjharlkybiidu`).
 */
export const MARKET_SHARING_READY = true;

const optKey = 'elioscope.market-share';
const cacheKey = (server: string) => `elioscope.community-prices.${server}`;
const CACHE_TTL = 15 * 60_000;

export const marketSharingAvailable = () => MARKET_SHARING_READY && communityReady();
export function marketSharingOn() {
  return typeof localStorage !== 'undefined' && localStorage.getItem(optKey) === '1';
}
export function setMarketSharing(on: boolean) {
  localStorage.setItem(optKey, on ? '1' : '0');
}

/** Sends a page's reports; only with the switch on. A failure leaves the local scan untouched. */
export async function shareMarketReports(reports: MarketReport[]) {
  if (!marketSharingAvailable() || !marketSharingOn() || !reports.length) return 0;
  const install = installId();
  const response = await communityRequest('market_reports?on_conflict=install,server,item_id,seen_at', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal,resolution=ignore-duplicates' },
    body: JSON.stringify(reports.map(report => ({ ...report, install }))),
  });
  if (!response.ok) throw new Error(`El servidor de la comunidad respondió ${response.status}.`);
  return reports.length;
}

type Cached = { at: number; prices: Record<number, CommunityPrice> };

export function cachedCommunityPrices(server: string): Record<number, CommunityPrice> {
  try { return (JSON.parse(localStorage.getItem(cacheKey(server)) ?? 'null') as Cached | null)?.prices ?? {}; } catch { return {}; }
}

/** The server's prices, downloaded at most every 15 min (the summary refreshes every 10). Reading needs no opt-in. */
export async function loadCommunityPrices(server: string): Promise<Record<number, CommunityPrice>> {
  if (!marketSharingAvailable()) return {};
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey(server)) ?? 'null') as Cached | null;
    if (cached && Date.now() - cached.at < CACHE_TTL) return cached.prices;
    type Row = { item_id: number; kamas: number; sockets: number[]; sublimation: boolean; seen_at: string; installs: number };
    const rows = await readAllPages<Row>(async (from, to) => {
      const response = await communityRequest(
        `market_latest?select=item_id,kamas,sockets,sublimation,seen_at,installs&server=eq.${encodeURIComponent(server)}&order=item_id`,
        { headers: { 'Range-Unit': 'items', Range: `${from}-${to}` } },
      );
      return response.ok ? await response.json() as Row[] : null;
    });
    if (!rows) return cached?.prices ?? {};
    const prices = Object.fromEntries(rows.map(row => [row.item_id, { kamas: row.kamas, sockets: row.sockets, sublimation: row.sublimation, at: Date.parse(row.seen_at), installs: row.installs }]));
    localStorage.setItem(cacheKey(server), JSON.stringify({ at: Date.now(), prices }));
    return prices;
  } catch {
    return cachedCommunityPrices(server);
  }
}
