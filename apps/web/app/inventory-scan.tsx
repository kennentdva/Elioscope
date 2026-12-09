'use client';

import { Camera, Check, Coins, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { EquipmentIcon, RunningJalato } from './armory';
import type { CatalogIndex } from './builder-data';
import { fmt } from './builder-logic';
import { decodePng, loadIconBank } from './inventory-icons';
import { findKamas, itemsFor, mergeReads, readGrid, SURE, UNSURE, type IconBank } from './inventory-scan-logic';

type Entry = {
  key: string;
  section: string;
  thumb: string;
  score: number;
  candidates: number[];
  /** Item to save; 0 = don't save. */
  choice: number;
};

/**
 * "Leer mis piezas": captures the Wakfu window with the equipment window (O)
 * open, recognises every icon of the Equipables list and lets the player
 * confirm before the pieces are counted as owned.
 */
export function InventoryScan({ index, level, name, graphics, owned, onSave, onKamas, owner }: {
  /** Active character, to offer saving into its own bag or into the shared bank. */
  owner?: { name: string; bank: string };
  index: CatalogIndex | null;
  level: number;
  name: (id: number) => string;
  graphics: Map<number, number | undefined>;
  owned: Record<number, number>;
  onSave: (ids: number[], where: 'character' | 'bank') => void;
  onKamas: (kamas: number) => void;
}) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [kamas, setKamas] = useState<number | null>(null);
  const [bank, setBank] = useState<IconBank | null>(null);
  const [desktop, setDesktop] = useState(false);
  useEffect(() => setDesktop(Boolean(window.__TAURI__)), []);

  async function scan() {
    const tauri = window.__TAURI__;
    if (!index || !tauri) return;
    setError('');
    try {
      let icons = bank;
      if (!icons) {
        setBusy('Preparando iconos…');
        icons = await loadIconBank(index, (done, total) => setBusy(`Preparando iconos (solo la primera vez): ${Math.round(done * 100 / total)} %`));
        setBank(icons);
      }
      setBusy('Leyendo la ventana de Wakfu…');
      const capture = await tauri.core.invoke('capture_wakfu_window');
      const { pixels, canvas } = await decodePng(capture.png);
      setKamas(findKamas(capture));
      setBusy('Reconociendo piezas…');
      await new Promise(resolve => setTimeout(resolve, 20));
      const cells = readGrid(pixels, capture, icons);
      if (!cells.length) {
        setError('No se ve la lista «Equipables». En Wakfu abre el equipamiento (O) y deja visible la lista de la derecha.');
        return;
      }
      const read: Entry[] = await Promise.all(cells.map(async cell => {
        const candidates = [...new Set(cell.matches.flatMap(match => itemsFor(match.gfx, cell.border, index, level).slice(0, 2)))];
        const crop = new OffscreenCanvas(cell.rect.size, cell.rect.size);
        crop.getContext('2d')?.drawImage(canvas, cell.rect.x, cell.rect.y, cell.rect.size, cell.rect.size, 0, 0, cell.rect.size, cell.rect.size);
        const thumb = URL.createObjectURL(await crop.convertToBlob());
        const score = cell.matches[0]?.score ?? 0;
        return {
          key: `${cell.section}|${cell.matches[0]?.gfx}|${cell.border.map(c => c >> 4).join(',')}`,
          section: cell.section,
          thumb,
          score,
          candidates,
          choice: score >= UNSURE ? candidates[0] ?? 0 : 0,
        };
      }));
      setEntries(before => mergeReads(before, read));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy('');
    }
  }

  function clear() {
    entries.forEach(entry => URL.revokeObjectURL(entry.thumb));
    setEntries([]);
    setKamas(null);
  }

  const chosen = [...new Set(entries.map(entry => entry.choice).filter(Boolean))];
  const fresh = chosen.filter(id => !(owned[id] > 0));
  const review = entries.filter(entry => entry.score < SURE).length;

  return (
    <details className="inventory-scan">
      <summary><Camera size={15} /> Leer mis piezas desde Wakfu</summary>
      <p className="hint">
        En Wakfu abre el equipamiento (<kbd>O</kbd>) para ver la lista «Equipables» y, si quieres tus kamas, también el inventario (<kbd>I</kbd>).
        Pulsa Leer; si la lista tiene más piezas, desplázala y vuelve a pulsar: se juntan sin repetir.
      </p>
      <div className="inventory-scan-actions">
        <button type="button" className="button secondary compact" disabled={!desktop || !index || Boolean(busy)} onClick={() => void scan()}>
          {busy ? <RunningJalato /> : <Camera size={15} />} {entries.length ? 'Leer más' : 'Leer'}
        </button>
        {entries.length > 0 && <button type="button" className="button secondary compact" onClick={clear}><Trash2 size={14} /> Vaciar</button>}
        {busy && <span className="hint" role="status">{busy}</span>}
        {!desktop && <span className="hint">Disponible en la app de escritorio.</span>}
      </div>
      {error && <p className="sheet-warning" role="alert">{error}</p>}
      {kamas != null && (
        <p className="inventory-kamas"><Coins size={14} /> En tu inventario: {fmt(kamas)} K
          <button type="button" className="button secondary compact" onClick={() => onKamas(kamas)}>Usar como presupuesto</button></p>
      )}
      {entries.length > 0 && (
        <>
          <p className="hint">{fmt(entries.length)} casillas leídas · {review ? `${fmt(review)} para revisar (marcadas en ámbar)` : 'todas seguras'}. Corrige lo que no cuadre antes de guardar.</p>
          <ul className="inventory-read">
            {entries.map((entry, n) => (
              <li key={`${entry.key}-${n}`} className={entry.score >= SURE ? 'sure' : entry.score >= UNSURE ? 'check' : 'unknown'}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={entry.thumb} alt="" width={36} height={36} />
                <span className="item-frame">{entry.choice ? <EquipmentIcon itemId={entry.choice} slot={0} graphic={graphics.get(entry.choice)} /> : null}</span>
                <select aria-label={`Pieza de la casilla ${n + 1}`} value={entry.choice}
                  onChange={event => setEntries(list => list.map((item, k) => k === n ? { ...item, choice: Number(event.target.value) } : item))}>
                  {entry.candidates.map(id => {
                    const piece = index?.items.find(item => item.item_id === id);
                    return <option key={id} value={id}>{name(id)} · Nv. {piece?.level ?? '?'}</option>;
                  })}
                  <option value={0}>No guardar</option>
                </select>
                <small>{Math.round(entry.score * 100)} %</small>
              </li>
            ))}
          </ul>
          <div className="sheet-actions">
            <button type="button" className="button primary compact" disabled={!chosen.length}
              onClick={() => onSave(chosen, 'character')}>
              <Check size={15} /> Guardar {fmt(chosen.length)} piezas {owner ? `en ${owner.name}` : 'como mías'}{fresh.length < chosen.length ? ` (${fmt(fresh.length)} nuevas)` : ''}
            </button>
            {owner && <button type="button" className="button secondary compact" disabled={!chosen.length} title={owner.bank}
              onClick={() => onSave(chosen, 'bank')}>Guardar en el banco</button>}
          </div>
        </>
      )}
    </details>
  );
}
