'use client';

import { MarketScan } from './market-scan';
import { Search } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { slotNames, type Catalog, type MarketItem, type Movement, type Trade } from './builder-data';
import { currency, duplicateTradeMessage, fmt, formatCount, suggestMarketKamas } from './builder-logic';
import { marketView } from './market-history-logic';
import {
  listingUnitPrices,
  parseMarketOcrCapture,
  type MarketRowWarning,
  type ParsedMarketCapture,
  type ParsedMarketRow,
} from './market-ocr-logic';
import { normalizeSearch } from './professions-logic';

type Props = {
  catalog: Catalog;
  marketItems: MarketItem[];
  desktop: boolean;
  inventory: Record<number, number>;
  notices: Extract<Movement, { kind: 'sale_notice' }>[];
  confirm: (trade: Trade, slot?: string, deductStock?: boolean, allowDuplicate?: boolean) => Promise<void>;
  /** Saves offer prices read from «Buscar» as the player's prices (Oficios, recipes). */
  onSavePrices?: (prices: { itemId: number; unit: number }[]) => void;
};

const warningLabels: Record<MarketRowWarning, string> = {
  date_needs_review: 'Revisar fecha',
  no_time_in_history: 'Sin hora en historial',
  price_needs_review: 'Revisar precio',
  quantity_needs_review: 'Revisar cantidad',
  item_fuzzy_match: 'Nombre aproximado',
  item_needs_review: 'Elegir objeto',
};

const filterHintLabels = {
  sold: 'Filtro detectado: Vendidos',
  all: 'Filtro detectado: Todos (verifica el estado visual en Wakfu)',
  unsold: 'Filtro detectado: No vendidos',
} as const;

export function MarketReview({ catalog, marketItems, desktop, inventory, notices, confirm, onSavePrices }: Props) {
  const [parsedCapture, setParsedCapture] = useState<ParsedMarketCapture | null>(null);
  const [kind, setKind] = useState<'purchase' | 'sale'>('purchase');
  const [item, setItem] = useState('');
  const [itemSearch, setItemSearch] = useState('');
  const [quantity, setQuantity] = useState('');
  const [total, setTotal] = useState('');
  const [slot, setSlot] = useState('');
  const [notice, setNotice] = useState('');
  const [deductStock, setDeductStock] = useState(false);
  const [date, setDate] = useState('');
  const [message, setMessage] = useState('');
  const [possibleDuplicate, setPossibleDuplicate] = useState(false);
  const [busy, setBusy] = useState(false);

  const tradeableItems = useMemo(() => {
    const byId = new Map<number, MarketItem>();
    for (const entry of marketItems) byId.set(entry.id, entry);
    for (const entry of catalog.equipment) {
      if (!byId.has(entry.item_id)) {
        byId.set(entry.item_id, {
          id: entry.item_id,
          name: entry.name.es ?? `Objeto ${entry.item_id}`,
          level: 0,
        });
      }
    }
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'es') || a.id - b.id);
  }, [catalog.equipment, marketItems]);

  const itemById = useMemo(() => new Map(tradeableItems.map(entry => [entry.id, entry])), [tradeableItems]);

  const searchResults = useMemo(() => {
    const needle = normalizeSearch(itemSearch);
    if (!needle) return catalog.equipment.slice(0, 12).map(e => itemById.get(e.item_id)!).filter(Boolean);
    const numeric = /^\d+$/.test(needle) ? Number(needle) : null;
    const exact: MarketItem[] = [];
    const prefix: MarketItem[] = [];
    const partial: MarketItem[] = [];
    for (const entry of tradeableItems) {
      if (numeric !== null && entry.id === numeric) {
        exact.push(entry);
        continue;
      }
      const norm = normalizeSearch(entry.name);
      if (norm === needle) exact.push(entry);
      else if (norm.startsWith(needle)) prefix.push(entry);
      else if (norm.includes(needle)) partial.push(entry);
    }
    return [...exact, ...prefix, ...partial].slice(0, 15);
  }, [catalog.equipment, itemById, itemSearch, tradeableItems]);

  const selectedItem = item ? itemById.get(Number(item)) ?? null : null;
  const slots = [...new Set(catalog.candidates.filter(c => c.item_id === Number(item)).map(c => c.option.slot))];

  async function capture() {
    if (!window.__TAURI__) return;
    setBusy(true);
    setParsedCapture(null);
    try {
      const raw = await window.__TAURI__.core.invoke('review_market_window');
      const parsed = parseMarketOcrCapture(raw, tradeableItems);
      setParsedCapture(parsed);
      if (parsed.headerDetected && parsed.rows.length > 0) {
        setMessage(
          `Tabla detectada (${formatCount(parsed.rows.length, 'fila', 'filas')}). Selecciona una fila para revisar objeto, cantidad, fecha y precio del lote antes de confirmar.`,
        );
      } else if (parsed.fallbackLines.length > 0) {
        setMessage('No se detectó el encabezado del Historial (Fecha/Nombre/Precio). Puedes elegir una línea de texto para transcribir.');
      } else {
        setMessage('Windows no reconoció texto. Comprueba que el historial de mercado está visible.');
      }
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBusy(false);
    }
  }

  function applyRow(row: ParsedMarketRow) {
    if (row.saleStatus === 'unsold' || parsedCapture?.detectedFilter === 'unsold') return;
    setPossibleDuplicate(false);
    if (row.saleStatus === 'sold' || parsedCapture?.detectedFilter === 'sold') setKind('sale');
    setItem(row.matchedItem ? String(row.matchedItem.id) : '');
    setItemSearch(row.matchedItem ? row.matchedItem.name : row.rawName);
    setSlot('');
    setQuantity(row.quantity ? String(row.quantity) : '');
    setTotal(row.price ? String(row.price) : '');
    setDate(row.dateIso ? `${row.dateIso}T12:00` : '');
    const notes: string[] = [];
    if (!row.dateIso) notes.push('fecha ilegible en OCR (ingrésala manualmente)');
    else notes.push('el historial de Wakfu no muestra hora (se propuso 12:00)');
    if (row.price === null) notes.push('revisa el importe total');
    else notes.push('confirma si el importe corresponde al lote completo');
    if (row.matchConfidence !== 'exact') notes.push('verifica el artículo exacto');
    setMessage(`Fila ${row.rowIndex} cargada: ${notes.join('; ')}.`);
  }

  function suggestFallbackLine(line: string) {
    setPossibleDuplicate(false);
    const normLine = normalizeSearch(line);
    const matches = tradeableItems.filter(entry => entry.name.length >= 3 && normLine.includes(normalizeSearch(entry.name)));
    if (matches.length === 1) {
      setItem(String(matches[0].id));
      setItemSearch(matches[0].name);
    } else {
      setItem('');
    }
    setSlot('');
    setTotal(suggestMarketKamas(line));
    setQuantity('');
    setMessage('Comprueba el objeto, la cantidad, la fecha y el precio total del lote.');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = { item_id: Number(item), quantity: Number(quantity), kamas: Number(total), occurred_at: new Date(date).getTime() };
    if (!Object.values(values).every(value => Number.isSafeInteger(value) && value > 0)) {
      setMessage('Revisa el artículo, la fecha y los enteros positivos de la operación.');
      return;
    }
    setBusy(true);
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const allowDuplicate = possibleDuplicate && submitter?.getAttribute('value') === 'distinct';
    try {
      const id = crypto.randomUUID();
      await confirm(
        kind === 'purchase' ? { kind, id, ...values } : { kind, id, ...values, notice_id: notice || null },
        kind === 'purchase' && slot ? slotNames[Number(slot)] : undefined,
        deductStock,
        allowDuplicate,
      );
      setTotal('');
      setQuantity('');
      setSlot('');
      setNotice('');
      setPossibleDuplicate(false);
      setMessage('Movimiento confirmado en el libro local.');
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      setPossibleDuplicate(text === duplicateTradeMessage);
      setMessage(text);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <h2>Revisar una operación de mercado</h2>
          <p>{formatCount(tradeableItems.length, 'artículo comerciable disponible', 'artículos comerciables disponibles')} (equipo, recursos y consumibles).</p>
        </div>
      </div>
      <div className="log-import-body">
        {desktop && <MarketScan items={tradeableItems} onSavePrices={onSavePrices} />}
        {desktop && (
          <div className="ledger-actions">
            <button type="button" className="button secondary" disabled={busy} onClick={capture}>
              {busy ? 'Leyendo ventana…' : 'Leer ventana de Wakfu'}
            </button>
            {parsedCapture && (
              <button type="button" className="button ghost" onClick={() => setParsedCapture(null)}>
                Descartar lectura
              </button>
            )}
          </div>
        )}

        {parsedCapture?.headerDetected && parsedCapture.rows.length > 0 && (
          <div className="ocr-rows-box">
            {parsedCapture.detectedFilter && !parsedCapture.columns.includes('date') ? null : parsedCapture.detectedFilter && (
              <p className="callout">{filterHintLabels[parsedCapture.detectedFilter]}</p>
            )}
            {onSavePrices && !parsedCapture.columns.includes('date') && marketView(parsedCapture.fallbackLines.map(text => ({ text }))) === 'other' && (() => {
              // No date column: this is «Buscar» (offers), not the sales history.
              const offers = listingUnitPrices(parsedCapture.rows);
              return offers.length > 0 && (
                <div className="callout">
                  <span>Ofertas del Mercadillo: {formatCount(offers.length, 'precio legible', 'precios legibles')}. Guárdalos como tus precios para calcular recetas y el valor de tu stock en Oficios.</span>
                  <button type="button" className="button secondary compact" onClick={() => {
                    onSavePrices(offers);
                    setMessage(`${formatCount(offers.length, 'precio guardado', 'precios guardados')} en Oficios.`);
                  }}>Guardar precios</button>
                </div>
              );
            })()}
            <div className="item-list compact-list">
              {parsedCapture.rows.map(row => (
                <div className="result-item" key={row.rowIndex}>
                  <div>
                    <strong>
                      Fila {row.rowIndex} · {row.matchedItem?.name ?? (row.rawName || 'Objeto sin reconocer')}
                    </strong>
                    <small>
                      Fecha: {row.dateIso ?? (row.rawDate ? `${row.rawDate} (ilegible)` : '—')} ·{' '}
                      Cant.: {row.quantity ? fmt(row.quantity) : (row.rawQuantity || '—')} ·{' '}
                      Precio: {row.price ? currency(row.price) : (row.rawPrice || '—')}{row.saleStatus === 'unsold' ? ' · No vendido' : ''}
                    </small>
                    {row.warnings.length > 0 && (
                      <div className="round-chips">
                        {row.warnings.map(code => (
                          <span className="tag quote" key={code}>{warningLabels[code]}</span>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="button secondary compact"
                    disabled={row.saleStatus === 'unsold' || parsedCapture.detectedFilter === 'unsold' || marketView(parsedCapture.fallbackLines.map(text => ({ text }))) !== 'other'}
                    onClick={() => applyRow(row)}
                  >
                    Usar fila
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {parsedCapture && (!parsedCapture.headerDetected || parsedCapture.rows.length === 0) && parsedCapture.fallbackLines.length > 0 && (
          <label className="field">
            <span>Línea reconocida (modo texto plano)</span>
            <select defaultValue="" key={parsedCapture.fallbackLines.join('\n')} onChange={event => suggestFallbackLine(event.target.value)}>
              <option value="">Selecciona una línea</option>
              {parsedCapture.fallbackLines.map((line, index) => <option key={index} value={line}>{line}</option>)}
            </select>
          </label>
        )}

        <form onSubmit={save} onChange={() => setPossibleDuplicate(false)}>
          <fieldset className="log-controls" disabled={busy}>
            <label className="field">
              <span>Operación</span>
              <select value={kind} onChange={event => setKind(event.target.value as typeof kind)}>
                <option value="purchase">Compra</option>
                <option value="sale">Venta</option>
              </select>
            </label>

            <div className="field market-item-picker">
              <span>Objeto comerciable {selectedItem ? `· Seleccionado: ${selectedItem.name} (#${selectedItem.id})` : ''}</span>
              <label className="search">
                <Search size={15} />
                <input
                  type="search"
                  aria-label="Buscar objeto comerciable por nombre o ID"
                  placeholder="Busca equipo, recurso o ID…"
                  value={itemSearch}
                  onChange={event => {
                    setItemSearch(event.target.value);
                    if (!event.target.value.trim()) {
                      setItem('');
                      setSlot('');
                    }
                  }}
                />
              </label>
              <select
                aria-label="Seleccionar objeto comerciable"
                required
                value={item}
                onChange={event => {
                  const id = event.target.value;
                  setItem(id);
                  setSlot('');
                  const picked = itemById.get(Number(id));
                  if (picked) setItemSearch(picked.name);
                }}
              >
                <option value="">Selecciona un objeto</option>
                {selectedItem && !searchResults.some(entry => entry.id === selectedItem.id) && (
                  <option value={selectedItem.id}>{selectedItem.name} (#{selectedItem.id})</option>
                )}
                {searchResults.map(entry => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name}{entry.level > 0 ? ` · Nv. ${entry.level}` : ''} (#{entry.id})
                  </option>
                ))}
              </select>
            </div>

            <label className="field">
              <span>Fecha y hora local</span>
              <input type="datetime-local" required value={date} onChange={event => setDate(event.target.value)} />
            </label>
            <label className="field">
              <span>Unidades del lote</span>
              <input type="number" min="1" max="4294967295" required value={quantity} onChange={event => setQuantity(event.target.value)} />
            </label>
            <label className="field">
              <span>Total del lote en kamas</span>
              <input type="number" min="1" max={Number.MAX_SAFE_INTEGER} required value={total} onChange={event => setTotal(event.target.value)} />
            </label>
            {kind === 'purchase' ? (
              <label className="field">
                <span>Asignación al set</span>
                <select value={slot} onChange={event => setSlot(event.target.value)}>
                  <option value="">Solo inventario</option>
                  {slots.map(id => <option key={id} value={id}>Una unidad · {slotNames[id]}</option>)}
                </select>
              </label>
            ) : (
              <label className="field">
                <span>Aviso agregado asociado</span>
                <select value={notice} onChange={event => setNotice(event.target.value)}>
                  <option value="">Venta independiente</option>
                  {notices.map(n => (
                    <option key={n.id} value={n.id}>
                      {new Date(n.occurred_at).toLocaleString('es')} · {n.quantity} uds. · {currency(n.kamas)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {kind === 'sale' && (
              <label>
                <input type="checkbox" checked={deductStock} onChange={event => setDeductStock(event.target.checked)} /> Descontar del inventario ({inventory[Number(item)] ?? 0} disponibles)
              </label>
            )}
            <button type="submit" className="button primary">Confirmar {kind === 'purchase' ? 'compra' : 'venta'}</button>
            {possibleDuplicate && (
              <button type="submit" value="distinct" className="button secondary">Registrar como operación distinta</button>
            )}
          </fieldset>
        </form>
        <p role="status">{message}</p>
      </div>
    </section>
  );
}
