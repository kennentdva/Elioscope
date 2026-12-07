'use client';

import type { CatalogIndex } from './builder-data';
import { ICON, makeBank, type IconBank } from './inventory-scan-logic';

/**
 * Item icons reduced to ICON×ICON for matching. They are downloaded once from
 * the same public icon host the app already shows them from, and only the
 * small version is kept, in this browser's IndexedDB.
 */
const HOST = 'https://vertylo.github.io/wakassets/items';
const DB = 'elioscope-icons';
const STORE = 'banks';

type Stored = { gfx: number[]; rgba: Uint8Array };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function read(key: string): Promise<Stored | undefined> {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE).objectStore(STORE).get(key);
      request.onsuccess = () => resolve(request.result as Stored | undefined);
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}

async function write(key: string, value: Stored) {
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).clear();
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

async function shrink(gfx: number): Promise<Uint8ClampedArray | null> {
  const response = await fetch(`${HOST}/${gfx}.png`);
  if (!response.ok) return null;
  const bitmap = await createImageBitmap(await response.blob());
  try {
    const canvas = new OffscreenCanvas(ICON, ICON);
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, ICON, ICON);
    return context.getImageData(0, 0, ICON, ICON).data;
  } finally { bitmap.close(); }
}

/** The icon bank for this catalog; the first time it downloads every icon (about 30 MB). */
export async function loadIconBank(index: CatalogIndex, progress: (done: number, total: number) => void): Promise<IconBank> {
  const key = `${index.version}:${ICON}`;
  const cached = await read(key).catch(() => undefined);
  if (cached) {
    return makeBank(cached.gfx.map((gfx, n) => ({ gfx, rgba: cached.rgba.subarray(n * ICON * ICON * 4, (n + 1) * ICON * ICON * 4) })));
  }
  const wanted = [...new Set(index.items.map(item => item.gfx_id).filter((gfx): gfx is number => Boolean(gfx)))];
  const found: { gfx: number; rgba: Uint8ClampedArray }[] = [];
  let next = 0, done = 0;
  const worker = async () => {
    while (next < wanted.length) {
      const gfx = wanted[next++];
      const rgba = await shrink(gfx).catch(() => null);
      if (rgba) found.push({ gfx, rgba });
      progress(++done, wanted.length);
    }
  };
  await Promise.all(Array.from({ length: 16 }, worker));
  if (found.length < wanted.length * 0.5) throw new Error('No se pudieron descargar los iconos de objetos. Revisa la conexión y vuelve a intentarlo.');
  const rgba = new Uint8Array(found.length * ICON * ICON * 4);
  found.forEach((icon, n) => rgba.set(icon.rgba, n * ICON * ICON * 4));
  await write(key, { gfx: found.map(icon => icon.gfx), rgba }).catch(() => undefined);
  return makeBank(found);
}

/** Pixels of a base64 PNG (the Wakfu capture). */
export async function decodePng(base64: string) {
  const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('El navegador no puede leer la captura.');
    context.drawImage(bitmap, 0, 0);
    const image = context.getImageData(0, 0, bitmap.width, bitmap.height);
    return { pixels: { width: image.width, height: image.height, data: image.data }, canvas };
  } finally { bitmap.close(); }
}
