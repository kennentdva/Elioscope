'use client';

import { useEffect, useRef, useState } from 'react';
import { loadCatalogIndex, type MarketItem, type OcrCapture } from './builder-data';
import { getTauriBridge } from './combat-native';
import { parseMarketOcrCapture } from './market-ocr-logic';
import { CheckCircle2 } from 'lucide-react';
import { SocketShape } from './enchantments-panel';
import { kamasText } from './set-forge-logic';
import { mergeScanOffers, mergeScanPrices, pageKey, pageOf, pickVariant, rarityFilterOf, rowEnchant, saveScanOffers, saveScanPrices, scanCoverage, storedScanOffers, storedScanPrices } from './market-scan-logic';

const variantKey = (name: string, level: number) => `${name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()}|${level}`;

type Status = { status: 'no-market' | 'error' | 'stopped'; message?: string };
/** A row just read, for the live list: saved, or why not. */
type Seen = { key: string; name: string; kamas: number | null; sockets: number[]; sublimation: boolean; state: 'saved' | 'ambiguous' | 'unknown'; page?: number };

/**
 * «Escanear mercado»: the player turns the Mercadillo's pages in Wakfu and each page is read
 * when it settles. Elioscope never clicks: it only looks at the window, like a screenshot.
 */
export function MarketScan({ items, onSavePrices }: {
  items: MarketItem[];
  /** Also hands the prices to Oficios (recipes and stock value). */
  onSavePrices?: (prices: { itemId: number; unit: number }[]) => void;
}) {
  const [on, setOn] = useState(false);
  const [note, setNote] = useState('');
  const [progress, setProgress] = useState({ pages: 0, prices: 0, page: 0, total: 0 });
  const [recent, setRecent] = useState<Seen[]>([]);
  // `read`: page numbers of this list; a new search (another total) starts it again.
  const session = useRef({ since: 0, seen: new Set<string>(), read: new Set<number>(), total: 0 });
  // The listener lives as long as the component; these keep it reading the latest values.
  const itemsRef = useRef(items);
  const saveRef = useRef(onSavePrices);
  useEffect(() => { itemsRef.current = items; saveRef.current = onSavePrices; });
  // Pieces sharing a name and level (Bordigón raro, mítico and legendario), with their rarity.
  const variants = useRef(new Map<string, { id: number; quality?: number }[]>());
  useEffect(() => {
    void loadCatalogIndex().then(index => {
      const map = new Map<string, { id: number; quality?: number }[]>();
      for (const item of index.items) {
        const key = variantKey(item.name, item.level);
        map.set(key, [...(map.get(key) ?? []), { id: item.item_id, quality: item.quality }]);
      }
      variants.current = map;
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const bridge = getTauriBridge();
    if (!bridge?.event) return;
    const offs: Promise<() => void>[] = [];
    offs.push(bridge.event.listen<OcrCapture>('market:page', ({ payload }) => {
      const parsed = parseMarketOcrCapture(payload, itemsRef.current);
      // Only «Buscar» (offers): the sales history has a date column and other prices.
      if (!parsed.headerDetected || parsed.columns.includes('date') || !parsed.rows.length) return;
      const where = pageOf(parsed.fallbackLines);
      const filter = rarityFilterOf(payload);
      // A row is saved on the exact piece or not at all.
      let ambiguous = 0;
      const seenRows: Seen[] = [];
      const rows = parsed.rows.flatMap(row => {
        const enchant = row.y !== undefined ? rowEnchant(row.y, payload.marks ?? []) : { sockets: [], sublimation: false };
        const shown = { key: `${row.rowIndex}`, name: row.matchedItem?.name ?? row.rawName, kamas: row.price, ...enchant, page: where?.page };
        if (!row.matchedItem) { seenRows.push({ ...shown, state: 'unknown' }); return [row]; }
        const same = variants.current.get(variantKey(row.matchedItem.name, row.matchedItem.level)) ?? [{ id: row.matchedItem.id }];
        const id = pickVariant(same, filter);
        if (id === null) { ambiguous++; seenRows.push({ ...shown, state: 'ambiguous' }); return []; }
        seenRows.push({ ...shown, state: 'saved' });
        return [{ ...row, matchedItem: { ...row.matchedItem, id }, ...enchant }];
      });
      const key = pageKey(parsed.rows);
      if (session.current.seen.has(key)) return;
      session.current.seen.add(key);
      if (where) {
        if (where.pages !== session.current.total) { session.current.read = new Set(); session.current.total = where.pages; }
        session.current.read.add(where.page);
      }
      setRecent(old => [...seenRows.map(row => ({ ...row, key: `${key}-${row.key}` })), ...old].slice(0, 40));
      const at = Date.now();
      const { prices, added } = mergeScanPrices(storedScanPrices(), rows, at, session.current.since);
      // Each offer with its sockets, to weigh a bare piece against one with 4 sockets.
      saveScanOffers(mergeScanOffers(storedScanOffers(), rows, at, session.current.since));
      saveScanPrices(prices);
      const fresh = rows.flatMap(row => row.matchedItem && prices[row.matchedItem.id]?.at === at ? [{ itemId: row.matchedItem.id, unit: prices[row.matchedItem.id].kamas }] : []);
      if (fresh.length) saveRef.current?.(fresh);
      setNote(ambiguous ? `${ambiguous} filas sin guardar: hay piezas con el mismo nombre en varias rarezas. Filtra en el Mercadillo por una sola rareza (Legendario, Mítico…).` : '');
      setProgress(old => ({ pages: old.pages + 1, prices: old.prices + added, page: where?.page ?? old.page, total: where?.pages ?? old.total }));
    }));
    offs.push(bridge.event.listen<Status>('market:status', ({ payload }) => {
      if (payload.status === 'stopped') { setOn(false); return; }
      setNote(payload.status === 'no-market'
        ? 'Abre el Mercadillo en Wakfu, en «Buscar», con la lista de objetos a la vista.'
        : payload.message ?? 'No se pudo leer la ventana de Wakfu.');
    }));
    return () => { for (const off of offs) void off.then(stop => stop()).catch(() => {}); };
  }, []);

  // Leaving the screen stops the scan: no window reading nobody asked for.
  useEffect(() => () => { void getTauriBridge()?.core.invoke('market_scan_stop').catch(() => {}); }, []);

  async function toggle() {
    const bridge = getTauriBridge();
    if (!bridge) return;
    if (on) {
      await bridge.core.invoke('market_scan_stop').catch(() => {});
      setOn(false);
      return;
    }
    session.current = { since: Date.now(), seen: new Set(), read: new Set(), total: 0 };
    setProgress({ pages: 0, prices: 0, page: 0, total: 0 });
    setRecent([]);
    setNote('Buscando el Mercadillo en la ventana de Wakfu…');
    try {
      setOn(await bridge.core.invoke<boolean>('market_scan_start'));
    } catch (error) {
      setNote(String(error));
    }
  }

  const known = Object.keys(storedScanPrices()).length;
  const coverage = scanCoverage(session.current.read, progress.total);
  const percent = coverage.total ? Math.round(coverage.done / coverage.total * 100) : 0;
  return (
    <div className="market-scan callout" aria-live="polite">
      <div className="market-scan-head">
        <div>
          <strong>Escanear mercado</strong>
          <small>
            {on
              ? 'Pasa las páginas en Wakfu: cada una se lee sola cuando se queda quieta.'
              : `Lee los precios mientras pasas las páginas del Mercadillo («Buscar»). Elioscope no pulsa nada en el juego. ${known ? `Tienes ${known} precios guardados.` : ''}`}
          </small>
        </div>
        <button type="button" className={on ? 'button secondary' : 'button primary'} onClick={() => void toggle()}>
          {on ? 'Parar' : 'Empezar'}
        </button>
      </div>
      {(on || progress.pages > 0) && <div className="market-scan-progress">
        {coverage.complete
          ? <p className="market-scan-done"><CheckCircle2 size={15} /> Lista completa: {coverage.total} de {coverage.total} páginas leídas · {progress.prices} precios nuevos.</p>
          : <>
            <div className="market-scan-bar" role="progressbar" aria-valuemin={0} aria-valuemax={coverage.total || 1} aria-valuenow={coverage.done}
              aria-label="Páginas leídas"><span style={{ transform: `scaleX(${percent / 100})` }} /></div>
            <small>
              {coverage.total ? `${coverage.done} de ${coverage.total} páginas (${percent} %) · vas por la ${progress.page}` : `${progress.pages} páginas leídas`}
              {' · '}{progress.prices} precios nuevos
              {coverage.total > 0 && coverage.missing && <> · faltan: {coverage.missing}</>}
            </small>
          </>}
      </div>}
      {note && <small className="market-scan-note">{note}</small>}
      {recent.length > 0 && <ul className="market-scan-rows" aria-label="Objetos leídos">
        {recent.map(row => <li key={row.key} data-state={row.state}>
          <span className="market-scan-name">{row.name || '¿?'}</span>
          <span className="market-scan-sockets">{row.sockets.map((code, at) => <SocketShape key={at} color={Math.floor(code / 10)} size={14} full={code % 10 === 1} />)}</span>
          <span className="market-scan-price">{row.kamas !== null ? kamasText(row.kamas) : '—'}</span>
          <small>{row.state === 'saved' ? `pág. ${row.page ?? '?'}` : row.state === 'ambiguous' ? 'varias rarezas' : 'no reconocido'}</small>
        </li>)}
      </ul>}
    </div>
  );
}
