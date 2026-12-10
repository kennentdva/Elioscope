'use client';

import { ArrowDownToLine, ArrowUpFromLine, Coins, FileText, Receipt, TrendingUp } from 'lucide-react';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Stat } from './builder-controls';
import type { Catalog, MarketItem, Movement, OcrCapture, Trade, TradeCorrection } from './builder-data';
import { MarketReview } from './market-review';
import { MarketHistory } from './market-history';
import { normalizeServer } from './market-share-logic';
import { currency, fmt, formatCount, localMidnightUtcMs, localOffsetString } from './builder-logic';

type SaleNotice = Extract<Movement, { kind: 'sale_notice' }>;
declare global {
  interface Window {
    __TAURI__?: { core: {
      invoke(command: 'preview_market_log', args: { midnight: number }): Promise<SaleNotice[]>;
      invoke(command: 'review_market_window'): Promise<OcrCapture>;
      invoke(command: 'capture_wakfu_window'): Promise<OcrCapture & { png: string }>;
      invoke(command: 'read_active_combat_log'): Promise<string>;
      invoke(command: 'read_combat_log_delta', args: { offset: number | null }): Promise<{ text: string; next_offset: number; rotated: boolean }>;
      invoke(command: 'read_live_combat_bootstrap'): Promise<{
        text: string;
        chat_offset: number;
        tech_offset: number;
        rotated: boolean;
        roster: { name: string; breed_id: number; is_ai: boolean }[];
        log_available: boolean;
      }>;
      invoke(command: 'read_live_combat_tick', args: { chatOffset: number; techOffset: number }): Promise<{
        text: string;
        chat_offset: number;
        tech_offset: number;
        rotated: boolean;
        roster: { name: string; breed_id: number; is_ai: boolean }[];
        log_available: boolean;
      }>;
      invoke(command: 'set_always_on_top', args: { enabled: boolean }): Promise<boolean>;
    } };
  }
}

const dateTime = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function todayLocalIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function MarketPanel({
  records,
  buildTitle,
  catalog,
  marketItems,
  marketServer,
  ledgerScope,
  inventory,
  inventoryTrades,
  onTrade,
  onCorrectTrade,
  onDeleteRecord,
  ranking,
  itemName,
  totals,
  busy,
  onImportLedger,
  onExportLedger,
  onImportLog,
  pendingLogImport,
  onConfirmShiftedLogImport,
  onCancelShiftedLogImport,
  onSavePrices,
}: {
  onSavePrices?: (prices: { itemId: number; unit: number }[]) => void;
  records: Movement[];
  buildTitle: string;
  catalog: Catalog;
  marketItems: MarketItem[];
  marketServer: string | null;
  onTrade: (trade: Trade, slot?: string, deductStock?: boolean, allowDuplicate?: boolean) => Promise<void>;
  onCorrectTrade: (previous: Trade, correction: TradeCorrection, adjustUnknown: boolean) => Promise<void>;
  onDeleteRecord: (
    target: Extract<Movement, { kind: 'purchase' | 'sale' | 'sale_notice' }>,
    revertUnknown: boolean,
  ) => Promise<void>;
  ledgerScope: { server: string; profile: string } | undefined;
  inventory: Record<number, number>;
  inventoryTrades?: Record<string, boolean>;
  ranking: { item_id: number; units: number; revenue_kamas: number }[];
  itemName: (id: number) => string;
  totals: { purchaseKamas: number; setSpent: number; salesKamas: number; saleUnits: number };
  busy: boolean;
  onImportLedger: (event: ChangeEvent<HTMLInputElement>) => void;
  onExportLedger: () => void;
  onImportLog: (source: File | Movement[], dateIso: string, offset: string) => void;
  pendingLogImport: { notices: Movement[]; conflicts: number; dateIso: string; offset: string } | null;
  onConfirmShiftedLogImport: () => void;
  onCancelShiftedLogImport: () => void;
}) {
  const [editing, setEditing] = useState<Trade | null>(null);
  const [deleting, setDeleting] = useState<Extract<Movement, { kind: 'purchase' | 'sale' | 'sale_notice' }> | null>(null);
  const [revertUnknown, setRevertUnknown] = useState(false);
  const [correctedKamas, setCorrectedKamas] = useState('');
  const [correctedQuantity, setCorrectedQuantity] = useState('');
  const [adjustUnknown, setAdjustUnknown] = useState(false);
  const [saving, setSaving] = useState(false);
  const [correctionMessage, setCorrectionMessage] = useState('');
  const [visibleRows, setVisibleRows] = useState(40);
  const [movementFilter, setMovementFilter] = useState<'' | Trade['kind'] | 'sale_notice'>('');
  const [itemQuery, setItemQuery] = useState('');
  const inventoryTracked = editing && inventoryTrades && Object.hasOwn(inventoryTrades, editing.id)
    ? inventoryTrades[editing.id] : undefined;
  const deleteInventoryTracked = deleting && deleting.kind !== 'sale_notice' && inventoryTrades && Object.hasOwn(inventoryTrades, deleting.id)
    ? inventoryTrades[deleting.id] : undefined;
  const quantityChanged = editing && Number(correctedQuantity) !== editing.quantity;

  async function confirmDelete() {
    if (!deleting || saving) return;
    setSaving(true);
    setCorrectionMessage('');
    try {
      await onDeleteRecord(deleting, revertUnknown);
      setDeleting(null);
      setRevertUnknown(false);
      setCorrectionMessage('Movimiento eliminado del libro local.');
    } catch (error) {
      setCorrectionMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  }

  async function saveCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || saving) return;
    setSaving(true);
    setCorrectionMessage('');
    try {
      await onCorrectTrade(editing, { kamas: Number(correctedKamas), quantity: Number(correctedQuantity) }, adjustUnknown);
      setEditing(null);
      setCorrectionMessage(quantityChanged ? 'Movimiento corregido y guardado.' : 'Importe corregido y guardado.');
    } catch (error) {
      setCorrectionMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  }
  const [logDate, setLogDate] = useState(todayLocalIso);
  const [logOffset, setLogOffset] = useState(() => localOffsetString());
  const [desktop, setDesktop] = useState(false);
  const [reading, setReading] = useState(false);
  const [preview, setPreview] = useState<SaleNotice[]>([]);
  const [feedback, setFeedback] = useState('');
  useEffect(() => setDesktop(Boolean(window.__TAURI__?.core)), []);

  async function reviewLocalLog() {
    const bridge = window.__TAURI__;
    if (!bridge) return;
    setReading(true);
    setPreview([]);
    setFeedback('');
    try {
      const midnight = Number(localMidnightUtcMs(logDate, logOffset.trim()));
      const notices = await bridge.core.invoke('preview_market_log', { midnight });
      if (notices.some(notice => !Number.isSafeInteger(notice.kamas))) throw new Error('Importe fuera de rango.');
      setPreview(notices);
      setFeedback(notices.length ? formatCount(notices.length, 'aviso encontrado', 'avisos encontrados') : 'El registro activo no contiene avisos de venta reconocidos.');
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : String(error));
    } finally {
      setReading(false);
    }
  }

  const timeline = records
    .filter((record): record is Extract<Movement, { kind: 'purchase' | 'sale' | 'sale_notice' }> =>
      record.kind === 'purchase' || record.kind === 'sale' || record.kind === 'sale_notice')
    .slice()
    .sort((a, b) => b.occurred_at - a.occurred_at);
  const query = itemQuery.trim().toLocaleLowerCase('es');
  const filtered = timeline.filter(record => (!movementFilter || record.kind === movementFilter)
    && (!query || (record.kind !== 'sale_notice' && (itemName(record.item_id).toLocaleLowerCase('es').includes(query) || String(record.item_id) === query))));

  return (
    <div className="section-stack">
      <div className="stat-strip">
        <Stat icon={<Coins size={15} />} label="Compras totales" value={currency(totals.purchaseKamas)} detail="Libro local completo" />
        <Stat icon={<Receipt size={15} />} label="Gasto del conjunto" value={currency(totals.setSpent)} detail={buildTitle || 'Conjunto sin nombre'} />
        <Stat icon={<TrendingUp size={15} />} label="Ventas confirmadas" value={currency(totals.salesKamas)} detail={formatCount(totals.saleUnits, 'unidad vendida', 'unidades vendidas')} />
        <Stat icon={<FileText size={15} />} label="Movimientos" value={fmt(records.length)} detail="Guardados en IndexedDB" />
      </div>

      <div className="columns">
        <MarketReview catalog={catalog} marketItems={marketItems} desktop={desktop} confirm={onTrade} onSavePrices={onSavePrices} inventory={inventory} notices={records.filter(record => record.kind === 'sale_notice')} />
        <section className="panel">
          <div className="section-heading"><h2>Más vendidos por unidades</h2></div>
          {ranking.length ? <ol className="item-list">{ranking.slice(0, 10).map(row => <li className="result-item" key={row.item_id}>
            <strong>{itemName(row.item_id)}</strong><span>{fmt(row.units)} uds. · {currency(row.revenue_kamas)}</span>
          </li>)}</ol> : <p className="empty">Confirma una venta con su objeto para ver el ranking.</p>}
        </section>
      </div>
      <MarketHistory items={marketItems} records={ledgerScope && marketServer && normalizeServer(ledgerScope.server) !== marketServer ? [] : records} server={marketServer} desktop={desktop} />
      <div className="columns">
        <section className="panel">
          <div className="section-heading">
            <div>
              <h2><FileText size={19} /> {desktop ? 'Importar avisos de wakfu_chat.log' : 'Respaldo del libro (JSON)'}</h2>
              <p>Libro activo · {ledgerScope ? `${ledgerScope.server} / ${ledgerScope.profile}` : 'local / principal'}</p>
              <p>
                {desktop
                  ? 'El registro se procesa en tu equipo. Los avisos indican cuántos objetos se vendieron y por cuántos kamas en total.'
                  : 'Tus compras, ventas y precios se guardan en este navegador. Puedes exportarlos en JSON para hacer copia de seguridad o pasarlos a otro equipo.'}
              </p>
            </div>
          </div>
          <div className="log-import-body">
            {desktop && (
              <>
                <p className="callout log-note">
                  Indica la fecha de la <strong>última línea</strong> del archivo <code>wakfu_chat.log</code> en tu zona horaria. El parser reconstruye cruces de medianoche y genera IDs estables para evitar duplicados al reimportar.
                </p>
                <div className="log-controls">
                  <label className="field">
                    <span>Fecha final del log</span>
                    <input
                      type="date"
                      aria-label="Fecha final del log"
                      value={logDate}
                      disabled={reading}
                      onChange={event => { setLogDate(event.target.value); setPreview([]); setFeedback(''); }}
                    />
                  </label>
                  <label className="field">
                    <span>Zona horaria (UTC)</span>
                    <input
                      type="text"
                      aria-label="Zona horaria del log"
                      value={logOffset}
                      placeholder="-05:00"
                      disabled={reading}
                      onChange={event => { setLogOffset(event.target.value); setPreview([]); setFeedback(''); }}
                    />
                  </label>
                </div>
              </>
            )}
            <div className="ledger-actions">
              {desktop && <button type="button" className="button primary" onClick={reviewLocalLog} disabled={reading || busy}>
                {reading ? 'Leyendo registro…' : 'Revisar registro activo'}
              </button>}
              {desktop && (
                <label className="button primary import">
                  <ArrowDownToLine size={16} /> <span>Seleccionar wakfu_chat.log</span>
                  <input
                    type="file"
                    accept=".log,.txt,text/plain"
                    disabled={busy}
                    aria-label="Importar avisos de venta desde wakfu_chat.log"
                    onChange={event => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (file) onImportLog(file, logDate, logOffset.trim());
                    }}
                  />
                </label>
              )}
              <label className={`button ${desktop ? 'secondary' : 'primary'} import`}>
                <ArrowDownToLine size={15} /> <span>Importar libro JSON</span>
                <input type="file" accept=".json,application/json" disabled={busy} onChange={onImportLedger} aria-label="Importar archivo JSON del libro" />
              </label>
              <button type="button" className="button ghost" onClick={onExportLedger} disabled={!records.length}>
                <ArrowUpFromLine size={15} /> Exportar JSON
              </button>
            </div>
            {pendingLogImport && (
              <div className="callout" role="alert">
                <p>
                  Posible reimportación con fecha distinta: {formatCount(pendingLogImport.conflicts, 'aviso coincide', 'avisos coinciden')} en hora, cantidad e importe con otro día ({pendingLogImport.dateIso}). Comprueba la fecha final del log antes de confirmar.
                </p>
                <div className="ledger-actions">
                  <button type="button" className="button secondary" disabled={busy} onClick={onConfirmShiftedLogImport}>
                    Importar igualmente
                  </button>
                  <button type="button" className="button ghost" disabled={busy} onClick={onCancelShiftedLogImport}>
                    Cancelar
                  </button>
                </div>
              </div>
            )}
            {desktop && <div aria-live="polite">
              <p>{feedback}</p>
              {preview.length > 0 && <>
                <ul>{preview.map(notice => <li key={notice.id}>{dateTime.format(notice.occurred_at)} · {formatCount(notice.quantity, 'objeto', 'objetos')} · {currency(notice.kamas)}</li>)}</ul>
                <button type="button" className="button secondary" disabled={busy} onClick={() => onImportLog(preview, logDate, logOffset)}>Importar avisos revisados</button>
              </>}
            </div>}
          </div>
        </section>

        <section className="panel">
          <div className="section-heading">
            <div>
              <h2><Receipt size={19} /> Historial confirmado</h2>
              <p>{formatCount(timeline.length, 'operación registrada', 'operaciones registradas')}</p>
            </div>
          </div>
          {timeline.length > 0 && <div className="ledger-actions">
            <label className="field">
              <span>Tipo de movimiento</span>
              <select value={movementFilter} onChange={event => { setMovementFilter(event.target.value as typeof movementFilter); setVisibleRows(40); }}>
                <option value="">Todos</option><option value="purchase">Compras</option><option value="sale">Ventas detalladas</option><option value="sale_notice">Avisos agregados</option>
              </select>
            </label>
            <label className="field">
              <span>Buscar por objeto o ID</span>
              <input value={itemQuery} onChange={event => { setItemQuery(event.target.value); setVisibleRows(40); }} />
            </label>
          </div>}
          {filtered.length ? (
            <div className="item-list">
              {filtered.slice(0, visibleRows).map(record => (
                <div key={record.id}>
                <div className="result-item">
                  <div>
                    <strong>
                      {record.kind === 'sale_notice'
                        ? `Aviso de venta (${formatCount(record.quantity, 'objeto', 'objetos')})`
                        : itemName(record.item_id)}
                    </strong>
                    <small>
                      {record.kind === 'purchase' ? 'Compra' : record.kind === 'sale' ? 'Venta detallada' : 'Aviso agregado'} · {formatCount(record.quantity, 'unidad', 'unidades')} · {dateTime.format(record.occurred_at)}
                    </small>
                  </div>
                  <div className="inline-actions">
                    <span className={record.kind === 'purchase' ? 'tag quote' : 'tag'}>
                      {record.kind === 'purchase' ? '-' : '+'}{currency(record.kamas)}
                    </span>
                    {record.kind !== 'sale_notice' && editing?.id !== record.id && (
                      <button className="button ghost compact" type="button" disabled={saving || busy}
                        onClick={() => { setDeleting(null); setEditing(record); setCorrectedKamas(String(record.kamas)); setCorrectedQuantity(String(record.quantity)); setAdjustUnknown(false); setCorrectionMessage(''); }}>
                        Corregir
                      </button>
                    )}
                    {deleting?.id !== record.id && (
                      <button className="button ghost compact" type="button" disabled={saving || busy}
                        onClick={() => { setEditing(null); setDeleting(record); setRevertUnknown(false); setCorrectionMessage(''); }}>
                        Eliminar
                      </button>
                    )}
                  </div>
                </div>
                {deleting?.id === record.id && (
                  <div className="callout" role="alert">
                    <p>
                      ¿Eliminar este movimiento del libro local?
                      {record.kind === 'purchase' && ' Si estaba asignado a un conjunto, también se retirará esa asignación.'}
                      {record.kind !== 'sale_notice' && deleteInventoryTracked === true && ' Se revertirán sus existencias en el inventario.'}
                      {record.kind !== 'sale_notice' && deleteInventoryTracked === false && ' No alterará tus existencias actuales.'}
                    </p>
                    {record.kind !== 'sale_notice' && deleteInventoryTracked === undefined && (
                      <label className="check-row">
                        <input type="checkbox" checked={revertUnknown} disabled={saving} onChange={event => setRevertUnknown(event.target.checked)} />
                        <span>Revertir existencias en el inventario ({record.kind === 'purchase' ? `-${fmt(record.quantity)}` : `+${fmt(record.quantity)}`})</span>
                      </label>
                    )}
                    <div className="ledger-actions">
                      <button type="button" className="button primary compact" disabled={saving || busy} onClick={() => void confirmDelete()}>
                        Confirmar eliminación
                      </button>
                      <button type="button" className="button ghost compact" disabled={saving} onClick={() => { setDeleting(null); setCorrectionMessage(''); }}>
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
                {editing?.id === record.id && <form className="ledger-actions" onSubmit={saveCorrection}>
                  <label className="field">
                    <span>Unidades corregidas</span>
                    <input type="number" min={1} max={4294967295} required value={correctedQuantity}
                      disabled={saving} onChange={event => setCorrectedQuantity(event.target.value)} />
                  </label>
                  <label className="field">
                    <span>Total corregido en kamas</span>
                    <input type="number" min={1} max={Number.MAX_SAFE_INTEGER} required value={correctedKamas}
                      disabled={saving} onChange={event => setCorrectedKamas(event.target.value)} />
                  </label>
                  {quantityChanged && (inventoryTracked === undefined
                    ? <label><input type="checkbox" checked={adjustUnknown} disabled={saving} onChange={event => setAdjustUnknown(event.target.checked)} /> Ajustar existencias por la diferencia</label>
                    : <small>{inventoryTracked ? 'La diferencia ajustará las existencias.' : 'El ajuste quedará en el historial de ventas.'}</small>)}
                  <button type="submit" className="button primary" disabled={saving || busy || (!quantityChanged && Number(correctedKamas) === editing.kamas)}>Guardar corrección</button>
                  <button type="button" className="button ghost" disabled={saving} onClick={() => { setEditing(null); setCorrectionMessage(''); }}>Cancelar</button>
                </form>}
                </div>
              ))}
              {visibleRows < filtered.length && <button className="button secondary" type="button" onClick={() => setVisibleRows(count => count + 40)}>Ver más movimientos</button>}
            </div>
          ) : (
            <p className="empty">{timeline.length ? 'Ningún movimiento coincide con los filtros.' : 'Aún no hay movimientos registrados.'}</p>
          )}
          <p role="status">{correctionMessage}</p>
        </section>
      </div>
    </div>
  );
}
