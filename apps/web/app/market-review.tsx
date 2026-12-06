'use client';

import { useState, type FormEvent } from 'react';
import { slotNames, type Catalog, type Movement, type Trade } from './builder-data';
import { currency, duplicateTradeMessage, suggestMarketKamas } from './builder-logic';

type Props = {
  catalog: Catalog;
  desktop: boolean;
  inventory: Record<number, number>;
  notices: Extract<Movement, { kind: 'sale_notice' }>[];
  confirm: (trade: Trade, slot?: string, deductStock?: boolean, allowDuplicate?: boolean) => Promise<void>;
};

export function MarketReview({ catalog, desktop, inventory, notices, confirm }: Props) {
  const [lines, setLines] = useState<string[]>([]);
  const [kind, setKind] = useState<'purchase' | 'sale'>('purchase');
  const [item, setItem] = useState('');
  const [quantity, setQuantity] = useState('');
  const [total, setTotal] = useState('');
  const [slot, setSlot] = useState('');
  const [notice, setNotice] = useState('');
  const [deductStock, setDeductStock] = useState(false);
  const [date, setDate] = useState('');
  const [message, setMessage] = useState('');
  const [possibleDuplicate, setPossibleDuplicate] = useState(false);
  const [busy, setBusy] = useState(false);
  const slots = [...new Set(catalog.candidates.filter(c => c.item_id === Number(item)).map(c => c.option.slot))];

  async function capture() {
    if (!window.__TAURI__) return;
    setBusy(true);
    setLines([]);
    try {
      const result = await window.__TAURI__.core.invoke('review_market_window');
      setLines(result);
      setMessage(result.length ? 'Elige la línea del historial que quieras transcribir.' : 'Windows no reconoció texto. Comprueba que el historial está visible.');
    } catch (error) { setMessage(String(error)); }
    finally { setBusy(false); }
  }

  function suggest(line: string) {
    setPossibleDuplicate(false);
    const matches = catalog.equipment.filter(entry => entry.name.es && line.toLocaleLowerCase('es').includes(entry.name.es.toLocaleLowerCase('es')));
    setItem(matches.length === 1 ? String(matches[0].item_id) : '');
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
      setMessage('Revisa la fecha y los enteros positivos de la operación.');
      return;
    }
    setBusy(true);
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const allowDuplicate = possibleDuplicate && submitter?.getAttribute('value') === 'distinct';
    try {
      const id = crypto.randomUUID();
      await confirm(kind === 'purchase' ? { kind, id, ...values } : { kind, id, ...values, notice_id: notice || null }, kind === 'purchase' && slot ? slotNames[Number(slot)] : undefined, deductStock, allowDuplicate);
      setTotal(''); setQuantity(''); setSlot(''); setNotice('');
      setPossibleDuplicate(false);
      setMessage('Movimiento confirmado en el libro local.');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setPossibleDuplicate(message === duplicateTradeMessage);
      setMessage(message);
    }
    finally { setBusy(false); }
  }

  return <section className="panel">
    <div className="section-heading"><h2>Revisar una operación de mercado</h2></div>
    <div className="log-import-body">
      {desktop && <div className="ledger-actions">
        <button type="button" className="button secondary" disabled={busy} onClick={capture}>Leer ventana de Wakfu</button>
        {lines.length > 0 && <button type="button" className="button ghost" onClick={() => setLines([])}>Descartar lectura</button>}
      </div>}
      {lines.length > 0 && <label className="field"><span>Línea reconocida</span><select defaultValue="" key={lines.join('\n')} onChange={event => suggest(event.target.value)}>
        <option value="">Selecciona una línea</option>{lines.map((line, index) => <option key={index} value={line}>{line}</option>)}
      </select></label>}
      <form onSubmit={save} onChange={() => setPossibleDuplicate(false)}>
        <fieldset className="log-controls" disabled={busy}>
          <label className="field"><span>Operación</span><select value={kind} onChange={event => setKind(event.target.value as typeof kind)}><option value="purchase">Compra</option><option value="sale">Venta</option></select></label>
          <label className="field"><span>Objeto del catálogo activo</span><select required value={item} onChange={event => { setItem(event.target.value); setSlot(''); }}>
            <option value="">Selecciona un objeto</option>{catalog.equipment.map(entry => <option key={entry.item_id} value={entry.item_id}>{entry.name.es ?? entry.item_id}</option>)}
          </select></label>
          <label className="field"><span>Fecha y hora local</span><input type="datetime-local" required value={date} onChange={event => setDate(event.target.value)} /></label>
          <label className="field"><span>Unidades del lote</span><input type="number" min="1" max="4294967295" required value={quantity} onChange={event => setQuantity(event.target.value)} /></label>
          <label className="field"><span>Total del lote en kamas</span><input type="number" min="1" max={Number.MAX_SAFE_INTEGER} required value={total} onChange={event => setTotal(event.target.value)} /></label>
          {kind === 'purchase' ? <label className="field"><span>Asignación al set</span><select value={slot} onChange={event => setSlot(event.target.value)}>
            <option value="">Solo inventario</option>{slots.map(id => <option key={id} value={id}>Una unidad · {slotNames[id]}</option>)}
          </select></label> : <label className="field"><span>Aviso agregado asociado</span><select value={notice} onChange={event => setNotice(event.target.value)}>
            <option value="">Venta independiente</option>{notices.map(n => <option key={n.id} value={n.id}>{new Date(n.occurred_at).toLocaleString('es')} · {n.quantity} uds. · {currency(n.kamas)}</option>)}
          </select></label>}
          {kind === 'sale' && <label>
            <input type="checkbox" checked={deductStock} onChange={event => setDeductStock(event.target.checked)} /> Descontar del inventario ({inventory[Number(item)] ?? 0} disponibles)
          </label>}
          <button type="submit" className="button primary">Confirmar {kind === 'purchase' ? 'compra' : 'venta'}</button>
          {possibleDuplicate && <button type="submit" value="distinct" className="button secondary">Registrar como operación distinta</button>}
        </fieldset>
      </form>
      <p role="status">{message}</p>
    </div>
  </section>;
}
