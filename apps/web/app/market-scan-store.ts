/**
 * The market scan, alive for the whole app and not only while its tab is shown. With one
 * screen the panel folds into the orb on going back to Wakfu: when the scan lived in the
 * tab, folding it stopped the scan, and the player could not see whether pages were read.
 * The orb shows this state («12/54», ✓ or ?) over the game.
 */
import { loadCatalogIndex, type MarketItem, type OcrCapture } from './builder-data';
import { getTauriBridge } from './combat-native';
import { parseMarketOcrCapture } from './market-ocr-logic';
import {
  mergeScanOffers, mergeScanPrices, pageKey, pageOf, pickVariant, rarityFilterOf, rowEnchant, saveScanOffers, saveScanPrices,
  scanCoverage, storedScanOffers, storedScanPrices,
} from './market-scan-logic';
import { reportsFromPage } from './market-share-logic';
import { shareMarketReports } from './market-share';
import { collectQuotes, marketView, type ItemQuotes } from './market-history-logic';
import { saveMarketScanReport } from './market-history-store';

/** A row just read, for the live list: saved, or why not. */
export type SeenRow = { key: string; name: string; kamas: number | null; sockets: number[]; sublimation: boolean; state: 'saved' | 'ambiguous' | 'unknown'; page?: number };
/** The last thing the scan did: a page read (with how many prices it saved) or a miss. */
export type ScanBeat = { ok: boolean; saved: number; at: number; message?: string };
export type ScanState = {
  on: boolean;
  /** Paused by the player: the worker is off but the pages counted so far are kept. */
  paused: boolean;
  note: string;
  pages: number;
  prices: number;
  page: number;
  total: number;
  done: number;
  complete: boolean;
  missing: string;
  recent: SeenRow[];
  beat: ScanBeat | null;
  /** Rows read in this scan, and those left out: name not recognised, or a rarity in doubt. */
  rows: number;
  unknown: number;
  ambiguous: number;
};

type Status = { status: 'no-market' | 'error' | 'stopped'; message?: string };

const idle: ScanState = { on: false, paused: false, note: '', pages: 0, prices: 0, page: 0, total: 0, done: 0, complete: false, missing: '', recent: [], beat: null, rows: 0, unknown: 0, ambiguous: 0 };
let state: ScanState = idle;
const listeners = new Set<() => void>();
const newSession = (since: number, server: string | null) => ({ since, server, seen: new Set<string>(), read: new Set<number>(), total: 0, quotes: {} as Record<number, ItemQuotes>, invalid: 0 });
let session = newSession(0, null);
let historyWrite = Promise.resolve();
let items: MarketItem[] = [];
let savePrices: ((prices: { itemId: number; unit: number }[]) => void) | undefined;
/** Normalised server of the active character; null = prices are not shared. */
let server: string | null = null;
let variants = new Map<string, { id: number; quality?: number }[]>();
let attached = false;

const variantKey = (name: string, level: number) => `${name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()}|${level}`;

function set(next: Partial<ScanState>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

export function subscribeScan(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export const scanState = () => state;
export const idleScanState = () => idle;

/** The tab that shows the scan hands it the item list and where prices also go (Oficios). */
export const scanServer = () => server;
export function setScanServer(next: string | null) {
  server = next;
}

export function setScanContext(next: MarketItem[], onSavePrices?: (prices: { itemId: number; unit: number }[]) => void) {
  items = next;
  savePrices = onSavePrices;
}

function onPage(payload: OcrCapture) {
  if (!session.since) return;
  if (marketView(payload.lines) !== 'other') {
    set({ beat: { ok: false, saved: 0, at: Date.now(), message: 'Abre Buscar › Objetos en venta para escanear precios.' } });
    return;
  }
  const parsed = parseMarketOcrCapture(payload, items);
  // Only «Buscar» (offers): the sales history has a date column and other prices.
  if (!parsed.headerDetected || parsed.columns.includes('date') || !parsed.rows.length) {
    set({ beat: { ok: false, saved: 0, at: Date.now(), message: 'No reconocí la tabla de objetos.' } });
    return;
  }
  const where = pageOf(parsed.fallbackLines);
  const filter = rarityFilterOf(payload);
  // A row is saved on the exact piece or not at all.
  let ambiguous = 0;
  const seenRows: SeenRow[] = [];
  const rows = parsed.rows.flatMap(row => {
    const enchant = row.y !== undefined ? rowEnchant(row.y, payload.marks ?? []) : { sockets: [], sublimation: false };
    const shown = { key: `${row.rowIndex}`, name: row.matchedItem?.name ?? row.rawName, kamas: row.price, ...enchant, page: where?.page };
    if (!row.matchedItem) { seenRows.push({ ...shown, state: 'unknown' }); return [row]; }
    const same = variants.get(variantKey(row.matchedItem.name, row.matchedItem.level)) ?? [{ id: row.matchedItem.id }];
    const id = pickVariant(same, filter);
    if (id === null) { ambiguous++; seenRows.push({ ...shown, state: 'ambiguous' }); return []; }
    seenRows.push({ ...shown, state: 'saved' });
    return [{ ...row, matchedItem: { ...row.matchedItem, id }, ...enchant }];
  });
  const key = `${where?.page ?? '?'}:${pageKey(parsed.rows)}`;
  // The same page again (mouse over a row, a tooltip closing): nothing new, no beat.
  if (session.seen.has(key)) return;
  session.seen.add(key);
  if (where) {
    if (where.pages !== session.total) { session.read = new Set(); session.total = where.pages; }
    session.read.add(where.page);
  }
  const at = Date.now();
  const { prices, added } = mergeScanPrices(storedScanPrices(), rows, at, session.since);
  // Each offer with its sockets, to weigh a bare piece against one with 4 sockets.
  saveScanOffers(mergeScanOffers(storedScanOffers(), rows, at, session.since));
  saveScanPrices(prices);
  const captured = collectQuotes(session.quotes, rows, at);
  session.quotes = captured.quotes;
  session.invalid += captured.invalid;
  const fresh = rows.flatMap(row => row.matchedItem && prices[row.matchedItem.id]?.at === at ? [{ itemId: row.matchedItem.id, unit: prices[row.matchedItem.id].kamas }] : []);
  if (fresh.length) savePrices?.(fresh);
  // With the player's consent (checked inside), the page also goes to players of the same server.
  if (server) {
    const shared = rows.flatMap(row => row.matchedItem && row.price !== null && (row.quantity ?? 1) === 1
      ? [{ itemId: row.matchedItem.id, kamas: row.price, sockets: (row as { sockets?: number[] }).sockets ?? [], sublimation: (row as { sublimation?: boolean }).sublimation ?? false }] : []);
    void shareMarketReports(reportsFromPage(server, shared, at)).catch(() => {});
  }
  const saved = seenRows.filter(row => row.state === 'saved').length;
  const coverage = scanCoverage(session.read, session.total);
  set({
    note: ambiguous ? `${ambiguous} filas sin guardar: hay piezas con el mismo nombre en varias rarezas. Filtra en el Mercadillo por una sola rareza (Legendario, Mítico…).` : '',
    pages: state.pages + 1, prices: state.prices + added, page: where?.page ?? state.page, total: session.total,
    done: coverage.done, complete: coverage.complete, missing: coverage.missing,
    recent: [...seenRows.map(row => ({ ...row, key: `${key}-${row.key}` })), ...state.recent].slice(0, 40),
    rows: state.rows + seenRows.length,
    unknown: state.unknown + seenRows.filter(row => row.state === 'unknown').length,
    ambiguous: state.ambiguous + ambiguous,
    beat: { ok: saved > 0, saved, at, ...(saved ? {} : { message: 'Página leída, pero sin precios que guardar.' }) },
  });
  const report = { started: session.since, updated: at, server: session.server, pages: coverage.total ? coverage.done : state.pages,
    totalPages: coverage.total, missing: coverage.missing, rows: state.rows, unknown: state.unknown, ambiguous: state.ambiguous,
    invalid: session.invalid, quotes: session.quotes };
  historyWrite = historyWrite.then(() => saveMarketScanReport(report)).catch(() => {
    if (session.since === report.started) set({ note: 'No pude guardar el resumen del escaneo en el historial local.' });
  });
  // The whole list read: nothing left to watch.
  if (coverage.complete) void stopScan();
}

function onStatus(payload: Status) {
  if (payload.status === 'stopped') { set({ on: false }); return; }
  const message = payload.status === 'no-market'
    ? 'Abre el Mercadillo en Wakfu, en «Buscar», con la lista de objetos a la vista.'
    : payload.message ?? 'No se pudo leer la ventana de Wakfu.';
  set({ note: message, beat: { ok: false, saved: 0, at: Date.now(), message } });
}

function attach() {
  const bridge = getTauriBridge();
  if (attached || !bridge?.event) return;
  attached = true;
  void bridge.event.listen<OcrCapture>('market:page', ({ payload }) => onPage(payload));
  void bridge.event.listen<Status>('market:status', ({ payload }) => onStatus(payload));
  // Pieces sharing a name and level (Bordigón raro, mítico and legendario), with their rarity.
  void loadCatalogIndex().then(index => {
    const map = new Map<string, { id: number; quality?: number }[]>();
    for (const item of index.items) {
      const variantOf = variantKey(item.name, item.level);
      map.set(variantOf, [...(map.get(variantOf) ?? []), { id: item.item_id, quality: item.quality }]);
    }
    variants = map;
  }).catch(() => {});
}

export async function startScan() {
  const bridge = getTauriBridge();
  if (!bridge) return;
  attach();
  session = newSession(Date.now(), server);
  set({ ...idle, note: 'Buscando el Mercadillo en la ventana de Wakfu…' });
  try {
    set({ on: await bridge.core.invoke<boolean>('market_scan_start') });
  } catch (error) {
    set({ note: String(error) });
  }
}

/** Ending keeps everything read so far: each page is saved as soon as it is read. */
export async function stopScan() {
  await getTauriBridge()?.core.invoke('market_scan_stop').catch(() => {});
  set({ on: false, paused: false });
}

/** Pause: the window is no longer read, but the page count goes on where it was on resume. */
export async function pauseScan() {
  await getTauriBridge()?.core.invoke('market_scan_stop').catch(() => {});
  set({ on: false, paused: true, note: '' });
}

export async function resumeScan() {
  const bridge = getTauriBridge();
  if (!bridge) return;
  attach();
  set({ paused: false, note: 'Buscando el Mercadillo en la ventana de Wakfu…' });
  try {
    set({ on: await bridge.core.invoke<boolean>('market_scan_start') });
  } catch (error) {
    set({ note: String(error) });
  }
}
