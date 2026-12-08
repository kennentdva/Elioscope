'use client';

import { ClipboardCopy, ClipboardPaste, Minus, Plus, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { fmt } from './builder-logic';
import {
  branchNames,
  characteristicHelp,
  decodeGameCode,
  encodeGameCode,
  fitGameCode,
  branchPoints,
  branches,
  characteristicLines,
  clampPoints,
  clearBranchPoints,
  spentPoints,
  stepPoint,
  totalPointsSummary,
  typicalPoints,
  type Branch,
  type Points,
} from './characteristics-logic';
import { WakfuCharacteristicIcon } from './wakfu-icons';

const quickPresets: { id: string; icon: string; label: string; role: 'damage' | 'healing' | 'defensive' | 'support'; reach: 'melee' | 'distance' }[] = [
  { id: 'melee', icon: 'MELEE_DMG', label: 'Daño melé', role: 'damage', reach: 'melee' },
  { id: 'distance', icon: 'RANGED_DMG', label: 'Daño distancia', role: 'damage', reach: 'distance' },
  { id: 'tank', icon: 'RES_IN_PERCENT', label: 'Tanque', role: 'defensive', reach: 'melee' },
  { id: 'heal', icon: 'HEAL_IN_PERCENT', label: 'Cura', role: 'healing', reach: 'distance' },
  { id: 'support', icon: 'ARMOR_GIVEN', label: 'Apoyo', role: 'support', reach: 'distance' },
];

export function CharacteristicsPanel({
  level,
  points,
  ready = true,
  busy = false,
  onChange,
}: {
  level: number;
  points: Points;
  ready?: boolean;
  busy?: boolean;
  onChange: (next: Points) => void;
}) {
  const active = clampPoints(points, level);
  const avail = branchPoints(level);
  const spent = spentPoints(active);
  const summary = totalPointsSummary(active, level);
  const remainingTotal = summary.total - summary.spent;

  function adjust(lineId: string, delta: number) {
    onChange(stepPoint(active, level, lineId, delta));
  }

  function resetBranch(branch?: Branch) {
    onChange(clearBranchPoints(active, branch));
  }

  const code = encodeGameCode(active);
  const [draft, setDraft] = useState<string | null>(null);
  const [codeNote, setCodeNote] = useState('');

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCodeNote('Código copiado. En Wakfu, pulsa el botón de pegar junto a «Código de características».');
    } catch {
      setCodeNote('No se pudo copiar. Selecciona el código y cópialo a mano.');
    }
  }

  function applyCode(text: string) {
    try {
      const fit = fitGameCode(decodeGameCode(text), level);
      onChange(fit.points);
      setDraft(null);
      const notes = ['Características aplicadas desde el código del juego.'];
      if (fit.dropped.length) {
        notes.push(`No cabían en el nivel ${level}: ${fit.dropped.map(line => `${line.lost} en ${line.label}`).join(', ')}.`);
      }
      if (fit.left > 0) notes.push(`Te quedan ${fit.left} puntos por repartir.`);
      setCodeNote(notes.join(' '));
    } catch (error) {
      setCodeNote(error instanceof Error ? error.message : String(error));
    }
  }

  async function pasteCode() {
    try {
      applyCode(await navigator.clipboard.readText());
    } catch {
      setDraft('');
      setCodeNote('Pega el código en la casilla con Ctrl+V y pulsa Intro.');
    }
  }

  const branchBlock = (branch: Branch) => {
    const branchLeft = avail[branch] - spent[branch];
    return (
      <section key={branch} className="charac-branch" aria-label={branchNames[branch]}>
        <header className="charac-branch-head">
          <h3>{branchNames[branch]}</h3>
          <span className="charac-branch-count" title={`${fmt(spent[branch])} de ${fmt(avail[branch])} puntos repartidos`}>
            Restantes: <b className={branchLeft > 0 ? 'charac-left' : 'charac-full'}>{fmt(branchLeft)}</b>
          </span>
        </header>
        <ul className="charac-lines">
          {characteristicLines.filter(line => line.branch === branch).map(line => {
            const current = active[line.id] ?? 0;
            const capped = line.cap !== undefined && current >= line.cap;
            const canAdd = ready && !busy && !capped && branchLeft > 0;
            const canRemove = ready && !busy && current > 0;
            const help = `${line.label}: ${line.per} por punto${line.cap !== undefined ? `, máximo ${line.cap}` : ''}.\n${characteristicHelp[line.id] ?? ''}`;
            return (
              <li key={line.id} className="charac-line" data-active={current > 0} title={help}>
                <WakfuCharacteristicIcon code={line.icon} size={18} alt="" />
                <span className="charac-line-name">{line.label}</span>
                <span className="charac-stepper">
                  <button type="button" className="charac-step" disabled={!canRemove} aria-label={`Quitar punto en ${line.label}`}
                    title="Quitar 1 punto (Mayús+clic: −10)" onClick={event => adjust(line.id, event.shiftKey ? -10 : -1)}><Minus size={11} /></button>
                  <b className="charac-value" aria-label={`${line.label}: ${current}${line.cap !== undefined ? ` de ${line.cap}` : ''}`}>{current}</b>
                  <button type="button" className="charac-step" disabled={!canAdd} aria-label={`Añadir punto en ${line.label}`}
                    title="Añadir 1 punto (Mayús+clic: +10)" onClick={event => adjust(line.id, event.shiftKey ? 10 : 1)}><Plus size={11} /></button>
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    );
  };

  return (
    <div className="charac-panel">
      <div className="charac-toolbar">
        <div className="charac-summary">
          <strong>{fmt(summary.spent)} / {fmt(summary.total)} pts</strong>
          <small>{remainingTotal > 0 ? `${fmt(remainingTotal)} disponibles (Mayús+clic: ±10)` : 'Todos los puntos repartidos'}</small>
        </div>
        <div className="chip-row" role="group" aria-label="Repartos típicos">
          {quickPresets.map(preset => (
            <button key={preset.id} type="button" className="chip icon-chip" disabled={!ready || busy || summary.total === 0}
              title={`Reparto típico de ${preset.label.toLowerCase()}`}
              onClick={() => onChange(typicalPoints(level, { role: preset.role, reach: preset.reach }))}>
              <WakfuCharacteristicIcon code={preset.icon} size={15} />{preset.label}</button>
          ))}
        </div>
      </div>

      <div className="charac-columns">
        <div>{(['int', 'str', 'agi'] as Branch[]).map(branchBlock)}</div>
        <div>{(['luck', 'major'] as Branch[]).map(branchBlock)}</div>
      </div>

      <footer className="charac-foot">
        <form className="charac-code" onSubmit={event => { event.preventDefault(); if (draft) applyCode(draft); }}>
          <label htmlFor="charac-code-input">Código de características:</label>
          <input id="charac-code-input" value={draft ?? code} placeholder="Pega aquí un código de Wakfu" maxLength={400}
            onChange={event => setDraft(event.target.value)} onFocus={event => event.currentTarget.select()}
            onBlur={() => { if (draft !== null && !draft.trim()) setDraft(null); }} />
          <button type="button" className="charac-icon-btn" disabled={!code || draft !== null} onClick={() => void copyCode()}
            title="Copiar el código para pegarlo en Wakfu" aria-label="Copiar código de características"><ClipboardCopy size={15} /></button>
          <button type="button" className="charac-icon-btn" disabled={!ready || busy}
            onClick={() => draft ? applyCode(draft) : void pasteCode()}
            title="Pegar un código copiado en Wakfu y aplicarlo" aria-label="Pegar código de características"><ClipboardPaste size={15} /></button>
        </form>
        <button type="button" className="dj-link charac-reset-all" disabled={!ready || busy || summary.spent === 0} onClick={() => resetBranch()}>
          <RotateCcw size={13} /> Reiniciar las características
        </button>
        {codeNote && <small className="hint charac-note" role="status">{codeNote}</small>}
      </footer>
    </div>
  );
}
