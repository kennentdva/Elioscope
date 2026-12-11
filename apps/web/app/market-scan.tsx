'use client';

import { usePersistedState } from './persisted-state';
import { CheckCircle2, Pause, Play, Square } from 'lucide-react';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { MarketItem } from './builder-data';
import { OfferSockets } from './market-offers';
import { priceAgeDays, savedPriceRows, storedScanOffers, storedScanPrices } from './market-scan-logic';
import { idleScanState, pauseScan, resumeScan, scanServer, scanState, setScanContext, startScan, stopScan, subscribeScan } from './market-scan-store';
import { marketSharingAvailable, marketSharingOn, setMarketSharing } from './market-share';
import { kamasText } from './set-forge-logic';

/**
 * «Escanear mercado»: the player turns the Mercadillo's pages in Wakfu and each page is read
 * when it settles. Elioscope never clicks: it only looks at the window, like a screenshot.
 * The scan itself lives in `market-scan-store` and goes on with the panel folded.
 */
export function MarketScan({ items, onSavePrices }: {
  items: MarketItem[];
  /** Also hands the prices to Oficios (recipes and stock value). */
  onSavePrices?: (prices: { itemId: number; unit: number }[]) => void;
}) {
  useEffect(() => { setScanContext(items, onSavePrices); }, [items, onSavePrices]);
  const scan = useSyncExternalStore(subscribeScan, scanState, idleScanState);
  const { on, note, recent } = scan;
  const progress = scan;
  const coverage = { done: scan.done, total: scan.total, complete: scan.complete, missing: scan.missing };
  const [listOpen, setListOpen] = useState(false);
  const [sharing, setSharingState] = useState(() => marketSharingOn());
  const server = scanServer();
  const [query, setQuery] = usePersistedState('marketScan.query', '');
  const names = useMemo(() => new Map(items.map(item => [item.id, item.name])), [items]);
  // Re-read on each page saved (scan.prices changes) so the list shows what was just added.
  const saved = useMemo(() => listOpen ? savedPriceRows(storedScanPrices(), storedScanOffers(), id => names.get(id), query) : [],
    [listOpen, query, names, scan.prices]);

  const known = Object.keys(storedScanPrices()).length;
  const percent = coverage.total ? Math.round(coverage.done / coverage.total * 100) : 0;
  return (
    <div className="market-scan callout" aria-live="polite">
      <div className="market-scan-head">
        <div>
          <strong>Escanear mercado <span className="market-scan-state" data-state={on ? 'on' : scan.paused ? 'paused' : 'off'}>
            {on ? '● Escaneando' : scan.paused ? '⏸ En pausa' : 'Parado'}</span></strong>
          <small>
            {on
              ? 'Pasa las páginas en Wakfu: cada una se lee sola cuando se queda quieta.'
              : `Lee los precios mientras pasas las páginas del Mercadillo («Buscar»). Elioscope no pulsa nada en el juego. ${known ? `Tienes ${known} precios guardados.` : ''}`}
          </small>
        </div>
        <div className="market-scan-actions">
          {on && <button type="button" className="button secondary" onClick={() => void pauseScan()}><Pause size={14} /> Pausar</button>}
          {scan.paused && <button type="button" className="button primary" onClick={() => void resumeScan()}><Play size={14} /> Seguir</button>}
          {(on || scan.paused)
            ? <button type="button" className="button secondary" onClick={() => void stopScan()}><Square size={13} /> Terminar</button>
            : <button type="button" className="button primary" onClick={() => void startScan()}><Play size={14} /> Empezar</button>}
        </div>
      </div>
      {marketSharingAvailable() && (server
        ? <label className="check market-scan-share">
          <input type="checkbox" checked={sharing} onChange={event => { setMarketSharing(event.target.checked); setSharingState(event.target.checked); }} />
          Compartir mis precios con jugadores de «{server}»
          <small>Se envía la pieza, su precio más bajo, sus ranuras y la hora, con un identificador aleatorio: nunca tu nombre, tu cuenta ni tus kamas.</small>
        </label>
        : <small className="hint">Para compartir precios con tu servidor, ponle servidor a tu personaje en Personajes.</small>)}
      {(on || progress.pages > 0) && <div className="market-scan-progress">
        {coverage.complete
          ? <p className="market-scan-done"><CheckCircle2 size={15} /> Lista completa: {coverage.total} de {coverage.total} páginas leídas · {progress.prices} precios nuevos{scan.rows ? ` · ${scan.rows} ofertas${scan.unknown ? `, ${scan.unknown} sin reconocer` : ''}${scan.ambiguous ? `, ${scan.ambiguous} con varias rarezas` : ''}` : ''}.</p>
          : <>
            <div className="market-scan-bar" role="progressbar" aria-valuemin={0} aria-valuemax={coverage.total || 1} aria-valuenow={coverage.done}
              aria-label="Páginas leídas"><span style={{ transform: `scaleX(${percent / 100})` }} /></div>
            <small>
              {coverage.total ? `${coverage.done} de ${coverage.total} páginas (${percent} %) · vas por la ${progress.page}` : `${progress.pages} páginas leídas`}
              {' · '}{progress.prices} precios nuevos
              {coverage.total > 0 && coverage.missing && <> · faltan: {coverage.missing}</>}
            </small>
            {scan.rows > 0 && <small>{scan.rows} ofertas leídas{scan.unknown ? ` · ${scan.unknown} sin reconocer` : ''}{scan.ambiguous ? ` · ${scan.ambiguous} con varias rarezas` : ''}. Cada pieza guarda su oferta más barata.</small>}
            {!on && <small className="market-scan-stopped">{scan.paused ? 'En pausa: lo leído ya está guardado. «Seguir» continúa la cuenta de páginas.' : 'Terminado. Lo leído ya está guardado; al volver a empezar, las páginas se cuentan de nuevo.'}</small>}
            {on && scan.beat && <small className={scan.beat.ok ? 'market-scan-beat ok' : 'market-scan-beat miss'}>
              {scan.beat.ok ? `✓ Última página: ${scan.beat.saved} ${scan.beat.saved === 1 ? 'precio guardado' : 'precios guardados'}.` : `? ${scan.beat.message ?? 'No pude leer la página.'}`}
            </small>}
          </>}
      </div>}
      {note && <small className="market-scan-note">{note}</small>}
      {recent.length > 0 && <ul className="market-scan-rows" aria-label="Objetos leídos">
        {recent.map(row => <li key={row.key} data-state={row.state}>
          <span className="market-scan-name">{row.name || '¿?'}</span>
          <OfferSockets sockets={row.sockets} sublimation={row.sublimation} compact />
          <span className="market-scan-price">{row.kamas !== null ? kamasText(row.kamas) : '—'}</span>
          <small>{row.state === 'saved' ? `pág. ${row.page ?? '?'}` : row.state === 'ambiguous' ? 'varias rarezas' : 'no reconocido'}</small>
        </li>)}
      </ul>}
      {known > 0 && <details className="market-scan-saved" onToggle={event => setListOpen(event.currentTarget.open)}>
        <summary>Ver los {known} precios guardados</summary>
        <p className="hint">Una fila por pieza, con su oferta más barata. El total de «Objetos» del Mercadillo cuenta ofertas, y varias pueden ser de la misma pieza.</p>
        <input type="search" placeholder="Buscar pieza…" value={query} onChange={event => setQuery(event.target.value)} aria-label="Buscar en los precios guardados" />
        <ul className="market-scan-rows" aria-label="Precios guardados">
          {saved.slice(0, 300).map(row => <li key={row.id}>
            <span className="market-scan-name">{row.name}</span>
            <OfferSockets sockets={row.sockets} sublimation={row.sublimation} compact />
            <span className="market-scan-price">{kamasText(row.kamas)}</span>
            <small>{row.offers > 1 ? `${row.offers} ofertas · ` : ''}{priceAgeDays(row.at) ? `hace ${priceAgeDays(row.at)} d` : 'hoy'}</small>
          </li>)}
        </ul>
        {saved.length > 300 && <small className="hint">Se muestran 300 de {saved.length}: busca para encontrar el resto.</small>}
        {listOpen && query && !saved.length && <small className="hint">Ninguna pieza guardada con ese nombre.</small>}
      </details>}
    </div>
  );
}
