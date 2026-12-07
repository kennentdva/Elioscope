'use client';

import { Minus, Plus, RotateCcw } from 'lucide-react';
import { fmt } from './builder-logic';
import {
  branchNames,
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

const quickPresets: { id: string; label: string; role: 'damage' | 'healing' | 'defensive' | 'support'; reach: 'melee' | 'distance' }[] = [
  { id: 'melee', label: 'Daño melé', role: 'damage', reach: 'melee' },
  { id: 'distance', label: 'Daño distancia', role: 'damage', reach: 'distance' },
  { id: 'tank', label: 'Tanque', role: 'defensive', reach: 'melee' },
  { id: 'heal', label: 'Cura', role: 'healing', reach: 'distance' },
  { id: 'support', label: 'Apoyo', role: 'support', reach: 'distance' },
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

  return (
    <div className="charac-panel">
      <div className="charac-toolbar">
        <div className="charac-summary">
          <strong>{fmt(summary.spent)} / {fmt(summary.total)} pts</strong>
          <small>{remainingTotal > 0 ? `${fmt(remainingTotal)} disponibles (Mayús+clic: ±10)` : 'Todos los puntos repartidos'}</small>
        </div>
        <div className="chip-row" role="group" aria-label="Repartos típicos">
          {quickPresets.map(preset => (
            <button
              key={preset.id}
              type="button"
              className="chip"
              disabled={!ready || busy || summary.total === 0}
              onClick={() => onChange(typicalPoints(level, { role: preset.role, reach: preset.reach }))}
            >
              {preset.label}
            </button>
          ))}
          {summary.spent > 0 && (
            <button
              type="button"
              className="chip clear"
              disabled={!ready || busy}
              title="Reiniciar todos los puntos"
              onClick={() => resetBranch()}
            >
              <RotateCcw size={12} /> Reiniciar
            </button>
          )}
        </div>
      </div>

      <div className="charac-branches">
        {branches.map(branch => {
          const branchTotal = avail[branch];
          const branchSpent = spent[branch];
          const branchLeft = branchTotal - branchSpent;
          const lines = characteristicLines.filter(line => line.branch === branch);
          return (
            <section key={branch} className="charac-branch" aria-label={branchNames[branch]}>
              <header className="charac-branch-head">
                <h3>{branchNames[branch]}</h3>
                <div className="charac-branch-count">
                  <span className={branchLeft > 0 ? 'charac-left' : 'charac-full'}>
                    {fmt(branchSpent)} / {fmt(branchTotal)}
                    {branchLeft > 0 ? ` · ${fmt(branchLeft)} libres` : ''}
                  </span>
                  {branchSpent > 0 && (
                    <button
                      type="button"
                      className="icon-button charac-reset"
                      disabled={!ready || busy}
                      title={`Reiniciar ${branchNames[branch]}`}
                      aria-label={`Reiniciar ${branchNames[branch]}`}
                      onClick={() => resetBranch(branch)}
                    >
                      <RotateCcw size={12} />
                    </button>
                  )}
                </div>
              </header>
              <ul className="charac-lines">
                {lines.map(line => {
                  const current = active[line.id] ?? 0;
                  const capped = line.cap !== undefined && current >= line.cap;
                  const canAdd = ready && !busy && !capped && branchLeft > 0;
                  const canRemove = ready && !busy && current > 0;
                  return (
                    <li key={line.id} className="charac-line" data-active={current > 0}>
                      <WakfuCharacteristicIcon code={line.icon} size={18} alt="" />
                      <span className="charac-line-text">
                        <strong>{line.label}</strong>
                        <small>{line.per}</small>
                      </span>
                      <span className="charac-line-value">
                        <b>{current}</b>
                        {line.cap !== undefined && <small>/{line.cap}</small>}
                      </span>
                      <div className="charac-stepper">
                        <button
                          type="button"
                          className="icon-button"
                          disabled={!canRemove}
                          aria-label={`Quitar punto en ${line.label}`}
                          title="Quitar 1 punto (Mayús+clic: −10)"
                          onClick={event => adjust(line.id, event.shiftKey ? -10 : -1)}
                        >
                          <Minus size={13} />
                        </button>
                        <button
                          type="button"
                          className="icon-button"
                          disabled={!canAdd}
                          aria-label={`Añadir punto en ${line.label}`}
                          title="Añadir 1 punto (Mayús+clic: +10)"
                          onClick={event => adjust(line.id, event.shiftKey ? 10 : 1)}
                        >
                          <Plus size={13} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
