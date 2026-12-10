'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { MarketItem, Movement } from './builder-data';
import { makeListing, marketView, priceHistory, type MarketScanReport, type OwnListing } from './market-history-logic';
import { marketHistoryEvent, readMarketHistory, saveOwnListing } from './market-history-store';
import { parseMarketOcrCapture } from './market-ocr-logic';
import { kamasText } from './set-forge-logic';

const time = new Intl.DateTimeFormat('es-CO', { dateStyle: 'short', timeStyle: 'short' });

export function MarketHistory({ items, records, server, desktop }: { items: MarketItem[]; records: Movement[]; server: string | null; desktop: boolean }) {
  const [data, setData] = useState<{ scans: MarketScanReport[]; listings: OwnListing[] }>({ scans: [], listings: [] });
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<MarketItem>();
  const [feedback, setFeedback] = useState('');
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<OwnListing[]>([]);
  useEffect(() => {
    let live = true;
    let request = 0;
    const refresh = () => {
      const current = ++request;
      void readMarketHistory().then(next => { if (live && current === request) setData(next); })
        .catch(() => { if (live) setFeedback('No se pudo abrir el historial de precios local.'); });
    };
    refresh();
    window.addEventListener(marketHistoryEvent, refresh);
    return () => { live = false; window.removeEventListener(marketHistoryEvent, refresh); };
  }, []);

  const needle = query.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const matches = needle && !selected ? items.filter(item => item.name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().includes(needle)).slice(0, 8) : [];
  const scans = data.scans.filter(scan => scan.server === server);
  const prices = selected ? priceHistory(selected.id, server, scans, data.listings, records) : [];
  const lastSaleOffer = prices.find(row => row.source === 'Oferta individual');
  const latest = scans[0];

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || loading) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setLoading(true);
    try {
      await saveOwnListing(makeListing(selected.id, Number(fields.get('quantity')), Number(fields.get('price')), Date.now(), server, crypto.randomUUID()));
      form.reset();
      setFeedback('Anuncio propio guardado.');
    } catch { setFeedback('No se pudo guardar el anuncio. Revisa la cantidad y el total.'); }
    finally { setLoading(false); }
  }

  async function capture() {
    const bridge = window.__TAURI__;
    if (!bridge || loading) return;
    setPreview([]);
    setLoading(true);
    try {
      const raw = await bridge.core.invoke('review_market_window');
      if (marketView(raw.lines) !== 'own-sales') {
        setFeedback('Abre Mercadillo › Mis ofertas › Mis objetos en venta y vuelve a leer.');
        return;
      }
      const parsed = parseMarketOcrCapture(raw, items);
      const at = Date.now();
      const rows = parsed.rows.flatMap(row => {
        const item = row.matchedItem;
        if (!item || row.matchConfidence !== 'exact' || row.quantity === null || row.price === null) return [];
        if (items.filter(candidate => candidate.name === item.name && candidate.level === item.level).length !== 1) return [];
        // Quantity and displayed price alone cannot establish the payable total for a lot.
        if (row.quantity !== 1 || row.price <= 0 || !Number.isSafeInteger(row.price)) return [];
        return [makeListing(item.id, 1, row.price, at, server, JSON.stringify(['ocr', server, item.id, row.price]))];
      });
      const existing = new Set(data.listings.map(listing => listing.id));
      setPreview([...new Map(rows.filter(row => !existing.has(row.id)).map(row => [row.id, row])).values()]);
      const omitted = parsed.rows.length - rows.length;
      setFeedback(rows.length ? `${omitted} filas pendientes de revisión manual (lotes o datos ambiguos).` : 'No encontré publicaciones individuales con datos suficientes.');
    } catch { setFeedback('No se pudo leer Mis objetos en venta.'); }
    finally { setLoading(false); }
  }

  async function savePreview() {
    if (loading || preview.some(row => row.server !== server)) return;
    setLoading(true);
    let saved = 0;
    try {
      for (const row of preview) { await saveOwnListing(row); saved++; }
      setFeedback(`Anuncios propios guardados: ${saved}.`);
    } catch { setFeedback(`Se guardaron ${saved} anuncios. Reintenta el resto.`); }
    finally { setPreview(rows => rows.slice(saved)); setLoading(false); }
  }

  return <section className="panel" aria-label="Historial de precios">
    <div className="section-heading"><h2>Historial de precios</h2></div>
    <div className="log-import-body section-stack">
      {desktop && latest && <details>
        <summary>Escaneos guardados ({scans.length})</summary>
        <ol className="item-list" aria-label="Escaneos guardados">
          {scans.map(scan => <li className="result-item" key={scan.started}>
            <strong>{time.format(scan.updated)}</strong>
            <span>{scan.pages}{scan.totalPages ? ` de ${scan.totalPages}` : ''} páginas · {scan.rows} filas · {Object.keys(scan.quotes).length} piezas con precio</span>
            <small>{scan.unknown + scan.ambiguous + scan.invalid} filas pendientes{scan.missing ? ` · Páginas faltantes: ${scan.missing}` : ''}</small>
          </li>)}
        </ol>
      </details>}
      {desktop && <button type="button" className="button secondary compact" onClick={capture} disabled={loading}>Leer mis objetos en venta</button>}
      {preview.length > 0 && <div className="callout">
        <ul className="item-list" aria-label="Anuncios detectados">{preview.map(row => <li key={row.id}>{items.find(item => item.id === row.itemId)?.name} · {kamasText(row.total)}</li>)}</ul>
        <button type="button" className="button secondary compact" disabled={loading || preview.some(row => row.server !== server)} onClick={savePreview}>Guardar anuncios ({preview.length})</button>
        <button type="button" className="button ghost compact" disabled={loading} onClick={() => setPreview([])}>Descartar</button>
      </div>}
      <label className="field"><span>Buscar objeto para ver sus precios</span><input type="search" value={query} onChange={event => { setQuery(event.target.value); setSelected(undefined); }} /></label>
      {matches && matches.length > 0 && <ul className="item-list">{matches.map(item => <li key={item.id}>
        <button type="button" className="button secondary compact" onClick={() => { setSelected(item); setQuery(item.name); }}>{item.name} · Nv. {item.level} · #{item.id}</button>
      </li>)}</ul>}
      {selected && <>
        <p>{lastSaleOffer ? `Última referencia para una unidad: ${kamasText(lastSaleOffer.total)} · ${time.format(lastSaleOffer.at)}` : 'Sin oferta individual escaneada para esta pieza.'}</p>
        {prices.length > 0 && <ul className="item-list" aria-label="Precios del objeto">
          {prices.slice(0, 40).map(row => <li key={`${row.source}:${row.id}`} className="result-item">
            <strong>{row.source}</strong><span>{row.quantity} ud. · {kamasText(row.total)} total{row.quantity > 1 ? ` · ≈ ${kamasText(Math.round(row.total / row.quantity))}/ud.` : ''}</span><small>{time.format(row.at)}</small>
          </li>)}
        </ul>}
        <form className="log-controls" onSubmit={add}>
          <label className="field"><span>Cantidad anunciada</span><input name="quantity" type="number" min={1} defaultValue={1} required /></label>
          <label className="field"><span>Precio total anunciado (K)</span><input name="price" type="number" min={1} required /></label>
          <button className="button secondary compact" disabled={loading}>Anotar anuncio propio</button>
        </form>
      </>}
      {feedback && <small role="status">{feedback}</small>}
    </div>
  </section>;
}
