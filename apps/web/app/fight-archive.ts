import type { NativeFight } from './combat-native';

/**
 * Full fight detail for the Diario (spells, turns, states, every hit), kept apart
 * from the workspace so saving the workspace stays small and fast. Each fight is
 * gzip-compressed JSON (about 8× smaller): a long dungeon fight is ~3 KB on disk.
 * Local only: IndexedDB of this app, nothing is sent anywhere.
 */

const DB = 'elioscope-fights';
const STORE = 'details';

type Stored = { key: string; savedAt: number; startedAt: number; bytes: number; data: Blob | string };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'key' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function pack(fight: NativeFight): Promise<{ data: Blob | string; bytes: number }> {
  const json = JSON.stringify(fight);
  if (typeof CompressionStream === 'undefined') return { data: json, bytes: json.length };
  const blob = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
  return { data: blob, bytes: blob.size };
}

async function unpack(data: Blob | string): Promise<NativeFight> {
  if (typeof data === 'string') return JSON.parse(data) as NativeFight;
  const text = await new Response(data.stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return JSON.parse(text) as NativeFight;
}

function done(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    transaction.onerror = () => reject(transaction.error);
  });
}

/** Saves (or replaces) the full detail of these fights. */
export async function saveFightDetails(fights: { key: string; fight: NativeFight }[]) {
  if (fights.length === 0) return;
  // Compress first: IndexedDB transactions close if they wait on other promises.
  const rows: Stored[] = await Promise.all(fights.map(async ({ key, fight }) => {
    const { data, bytes } = await pack(fight);
    return { key, savedAt: Date.now(), startedAt: fight.startedAt, bytes, data };
  }));
  const db = await open();
  try {
    const transaction = db.transaction(STORE, 'readwrite');
    const store = transaction.objectStore(STORE);
    for (const row of rows) store.put(row);
    await done(transaction);
  } finally {
    db.close();
  }
}

/** The stored fights for these keys, in the same order; missing ones are skipped. */
export async function loadFightDetails(keys: string[]): Promise<{ key: string; fight: NativeFight }[]> {
  const db = await open();
  let rows: (Stored | undefined)[];
  try {
    const store = db.transaction(STORE).objectStore(STORE);
    rows = await Promise.all(keys.map(key => new Promise<Stored | undefined>((resolve, reject) => {
      const request = store.get(key);
      request.onsuccess = () => resolve(request.result as Stored | undefined);
      request.onerror = () => reject(request.error);
    })));
  } finally {
    db.close();
  }
  const out: { key: string; fight: NativeFight }[] = [];
  for (const row of rows) {
    if (!row) continue;
    try {
      out.push({ key: row.key, fight: await unpack(row.data) });
    } catch {
      /* a damaged row is skipped */
    }
  }
  return out;
}

export async function allRows(): Promise<Omit<Stored, 'data'>[]> {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const rows: Omit<Stored, 'data'>[] = [];
      const request = db.transaction(STORE).objectStore(STORE).openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return resolve(rows);
        const { key, savedAt, startedAt, bytes } = cursor.value as Stored;
        rows.push({ key, savedAt, startedAt, bytes });
        cursor.continue();
      };
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

/** How many fights have full detail and how much space they take. */
export async function fightArchiveUsage() {
  const rows = await allRows();
  return { fights: rows.length, bytes: rows.reduce((sum, row) => sum + row.bytes, 0) };
}

/** Keys with full detail saved. */
export async function fightArchiveKeys() {
  return new Set((await allRows()).map(row => row.key));
}

/** Deletes the detail of these fights (their summary in the Diario stays). */
export async function deleteFightDetails(keys: string[]) {
  if (keys.length === 0) return;
  const db = await open();
  try {
    const transaction = db.transaction(STORE, 'readwrite');
    const store = transaction.objectStore(STORE);
    for (const key of keys) store.delete(key);
    await done(transaction);
  } finally {
    db.close();
  }
}

/** Deletes the detail of fights older than `days`; returns how many were removed. */
export async function pruneFightDetails(days: number) {
  const limit = Date.now() - days * 86_400_000;
  const old = (await allRows()).filter(row => row.startedAt < limit).map(row => row.key);
  await deleteFightDetails(old);
  return old.length;
}

/** Deletes the detail of fights that started between `from` and `to`; returns how many. */
export async function deleteFightDetailsBetween(from: number, to: number) {
  const keys = (await allRows()).filter(row => row.startedAt >= from && row.startedAt <= to).map(row => row.key);
  await deleteFightDetails(keys);
  return keys.length;
}
