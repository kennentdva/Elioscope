import type { MarketScanReport, OwnListing } from './market-history-logic';

const DB = 'elioscope-market-history';
const SCANS = 'scans';
const LISTINGS = 'listings';
const KEEP_SCANS = 30;
export const marketHistoryEvent = 'elioscope:market-history';

function openHistory(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(SCANS, { keyPath: 'started' });
      request.result.createObjectStore(LISTINGS, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readMarketHistory(): Promise<{ scans: MarketScanReport[]; listings: OwnListing[] }> {
  const db = await openHistory();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([SCANS, LISTINGS]);
      const scans = tx.objectStore(SCANS).getAll();
      const listings = tx.objectStore(LISTINGS).getAll();
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => resolve({ scans: scans.result.reverse(), listings: listings.result });
    });
  } finally { db.close(); }
}

async function storeHistoryEntry(storeName: typeof SCANS | typeof LISTINGS, entry: MarketScanReport | OwnListing) {
  const db = await openHistory();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      store.put(entry);
      if (storeName === SCANS) {
        const keys = store.getAllKeys();
        keys.onsuccess = () => {
          for (const key of keys.result.slice(0, Math.max(0, keys.result.length - KEEP_SCANS))) store.delete(key);
        };
      }
    });
    window.dispatchEvent(new Event(marketHistoryEvent));
  } finally { db.close(); }
}

export const saveMarketScanReport = (report: MarketScanReport) => storeHistoryEntry(SCANS, report);
export const saveOwnListing = (listing: OwnListing) => storeHistoryEntry(LISTINGS, listing);
