'use client';

import { Camera, History, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { EquipmentIcon } from './armory';
import { diffSnapshots, type BuildSnapshot } from './build-history-logic';
import { slotNames, type PieceEnchantment } from './builder-data';
import type { CharacterSheet } from './character-sheet-logic';
import { CharacterSheetView } from './character-sheet';

const dateFmt = new Intl.DateTimeFormat('es', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/**
 * Per-build change timeline («Inicio → Actual»): lets the player keep their initial OCR scan
 * as baseline, compare what changed from start to finish, and restore any checkpoint.
 */
export function BuildHistory({
  history,
  currentEquipped,
  currentSheet,
  sheetOf,
  name,
  graphics,
  busy,
  onSaveSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
}: {
  history: readonly BuildSnapshot[];
  currentEquipped: Record<number, number>;
  currentSheet: CharacterSheet;
  sheetOf: (equipped: Record<number, number>, enchantments: Record<number, PieceEnchantment> | undefined, level: number, points: Record<string, number> | undefined) => CharacterSheet;
  name: (id: number) => string;
  graphics: Map<number, number | undefined>;
  busy?: boolean;
  onSaveSnapshot: (label: string) => void;
  onRestoreSnapshot: (snapshot: BuildSnapshot) => void;
  onDeleteSnapshot: (id: string) => void;
}) {
  const [label, setLabel] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const baseline = history.find(item => item.id === selectedId) ?? history[0];
  const diffs = baseline ? diffSnapshots(baseline.equipped, currentEquipped) : [];
  const baselineSheet = baseline ? sheetOf(baseline.equipped, baseline.enchantments, baseline.level, baseline.points) : null;

  return (
    <section className="panel workbench-share build-history" aria-label="Historial de cambios de la build">
      <div className="build-history-head">
        <h2><History size={17} /> Historial de la build</h2>
        <form className="build-history-save" onSubmit={event => {
          event.preventDefault();
          onSaveSnapshot(label.trim() || (history.length === 0 ? 'Inicio (build actual)' : `Foto #${history.length + 1}`));
          setLabel('');
        }}>
          <input
            value={label}
            onChange={event => setLabel(event.target.value)}
            maxLength={80}
            placeholder={history.length === 0 ? 'Etiqueta (ej. Inicio OCR)' : 'Nota de esta foto…'}
            aria-label="Etiqueta de la foto de la build"
          />
          <button type="submit" className="button secondary compact" disabled={busy || !Object.keys(currentEquipped).length}>
            <Camera size={14} /> Guardar foto
          </button>
        </form>
      </div>

      {history.length === 0 ? (
        <p className="hint">
          Guarda una foto de tu build actual (por ejemplo, la que escaneaste con el OCR) para comparar luego desde dónde empezaste hasta dónde terminaste. Al aplicar cambios del Armador o leer equipo del juego se guardan hitos solos.
        </p>
      ) : (
        <>
          {baseline && baselineSheet && (
            <div className="workbench-compare build-history-compare">
              <div>
                <p className="hint">
                  Comparando <b>{baseline.label}</b> ({baseline.at ? dateFmt.format(baseline.at) : 'base'}) → <b>Actual</b>.
                </p>
                <CharacterSheetView sheet={baselineSheet} after={currentSheet} />
              </div>
              <div>
                <h3>Cambios desde «{baseline.label}» ({diffs.length})</h3>
                {diffs.length > 0 ? (
                  <ul className="build-history-diffs">
                    {diffs.map(({ slot, from, to }) => (
                      <li key={slot}>
                        <span className="bh-slot">{slotNames[slot]}</span>
                        <span className="bh-pair">
                          {from !== undefined ? <><EquipmentIcon itemId={from} slot={slot} graphic={graphics.get(from)} /> {name(from)}</> : <em>Vacía</em>}
                          {' → '}
                          {to !== undefined ? <><EquipmentIcon itemId={to} slot={slot} graphic={graphics.get(to)} /> <b>{name(to)}</b></> : <em>Vacía</em>}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="hint">El equipo actual es igual al de esta foto.</p>
                )}
              </div>
            </div>
          )}

          <ol className="build-history-list">
            {history.map((snap, index) => {
              const active = baseline?.id === snap.id;
              return (
                <li key={snap.id} data-active={active}>
                  <button type="button" className="bh-pick" onClick={() => setSelectedId(snap.id)}>
                    <span className="bh-badge">{index === 0 ? 'Inicio' : snap.source === 'ocr' ? 'OCR' : snap.source === 'forge' ? 'Armador' : 'Foto'}</span>
                    <strong>{snap.label}</strong>
                    <small>{snap.at ? dateFmt.format(snap.at) : ''} · {Object.keys(snap.equipped).length} piezas</small>
                  </button>
                  <button type="button" className="button ghost compact" disabled={busy} title="Restaurar equipo, engarces y características de esta foto"
                    onClick={() => onRestoreSnapshot(snap)}><RotateCcw size={13} /> Restaurar</button>
                  <button type="button" className="icon-button" disabled={busy} aria-label={`Borrar foto ${snap.label}`}
                    onClick={() => onDeleteSnapshot(snap.id)}><Trash2 size={13} /></button>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
}
