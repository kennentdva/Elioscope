'use client';

import { useMemo, useState } from 'react';
import type { DungeonEntry } from './builder-data';
import { characterHistory, historyCharacters, trend, type HistoryPoint } from './combat-history-logic';

const num = new Intl.NumberFormat('es');
const day = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });
const when = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

type Metric = 'perTurn' | 'damage';
const metricLabel: Record<Metric, string> = { perTurn: 'Daño por turno', damage: 'Daño por combate' };
const ranges = [{ id: 7, label: '7 días' }, { id: 30, label: '30 días' }, { id: 0, label: 'Todo' }] as const;

/**
 * Diario › Historial: one character's damage fight after fight, to see whether a new build or
 * stuff performs better. Single series → no legend; filled dot = victory, hollow = defeat.
 */
export function CombatHistory({ entries }: { entries: DungeonEntry[] }) {
  const characters = useMemo(() => historyCharacters(entries), [entries]);
  const [name, setName] = useState<string>('');
  const [metric, setMetric] = useState<Metric>('perTurn');
  const [days, setDays] = useState<number>(30);
  const chosen = name || characters[0]?.name || '';
  const points = useMemo(() => {
    // The window is anchored to the newest fight, so old diaries still show something.
    const newest = entries.reduce((max, entry) => Math.max(max, entry.occurred_at), 0);
    const since = days ? newest - days * 86_400_000 : 0;
    return characterHistory(entries, chosen, since)
      .filter(point => metric === 'damage' || point.perTurn !== null);
  }, [entries, chosen, days, metric]);
  const values = points.map(point => (metric === 'damage' ? point.damage : point.perTurn ?? 0));
  const change = trend(values);
  if (!characters.length) return <p className="dj-empty-note">Aún no hay combates con aliados en el diario.</p>;
  const best = values.length ? Math.max(...values) : 0;
  const average = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
  return (
    <section className="ch" aria-label="Historial de combates">
      <div className="ch-filters">
        <label className="field compact-field"><span>Personaje</span>
          <select value={chosen} onChange={event => setName(event.target.value)}>
            {characters.map(entry => <option key={entry.name} value={entry.name}>{entry.name} ({entry.fights})</option>)}
          </select>
        </label>
        <div className="chip-row" role="group" aria-label="Medida">
          {(Object.keys(metricLabel) as Metric[]).map(key => <button key={key} type="button" className="chip" aria-pressed={metric === key} onClick={() => setMetric(key)}>{metricLabel[key]}</button>)}
        </div>
        <div className="chip-row" role="group" aria-label="Periodo">
          {ranges.map(range => <button key={range.id} type="button" className="chip" aria-pressed={days === range.id} onClick={() => setDays(range.id)}>{range.label}</button>)}
        </div>
      </div>
      <div className="ch-tiles">
        <div><small>Combates</small><strong>{points.length}</strong></div>
        <div><small>Media</small><strong>{num.format(Math.round(average))}</strong></div>
        <div><small>Mejor</small><strong>{num.format(best)}</strong></div>
        <div><small>Últimos 5 vs 5 anteriores</small>
          <strong>{change ? `${change.change >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(change.change * 100))} %` : '—'}</strong></div>
      </div>
      {points.length < 2
        ? <p className="dj-empty-note">{metric === 'perTurn' ? 'Hacen falta al menos 2 combates con turnos registrados.' : 'Hacen falta al menos 2 combates.'}</p>
        : <HistoryChart points={points} values={values} label={metricLabel[metric]} />}
      {points.length > 0 && <details className="ch-table">
        <summary>Ver como tabla</summary>
        <table>
          <thead><tr><th scope="col">Fecha</th><th scope="col">Mazmorra</th><th scope="col">Resultado</th><th scope="col">Turnos</th><th scope="col">Daño</th><th scope="col">Por turno</th></tr></thead>
          <tbody>
            {[...points].reverse().map(point => <tr key={point.at}>
              <td>{when.format(point.at)}</td><td>{point.dungeon || '—'}</td><td>{point.victory ? 'Victoria' : 'Derrota'}</td>
              <td>{point.turns ?? '—'}</td><td>{num.format(point.damage)}</td><td>{point.perTurn !== null ? num.format(point.perTurn) : '—'}</td>
            </tr>)}
          </tbody>
        </table>
      </details>}
    </section>
  );
}

function HistoryChart({ points, values, label }: { points: HistoryPoint[]; values: number[]; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const width = 720, height = 220, left = 56, right = 12, top = 12, bottom = 28;
  const max = Math.max(...values) * 1.1 || 1;
  const x = (index: number) => left + (points.length === 1 ? 0 : index * (width - left - right) / (points.length - 1));
  const y = (value: number) => top + (height - top - bottom) * (1 - value / max);
  const ticks = [0, 0.5, 1].map(f => Math.round(max * f / 1.1));
  const path = values.map((value, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(' ');
  const labelEvery = Math.max(1, Math.ceil(points.length / 8));
  const slot = (width - left - right) / Math.max(1, points.length - 1);
  const shown = hover !== null ? points[hover] : null;
  return (
    <figure className="ch-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${label}, combate a combate`} onMouseLeave={() => setHover(null)}>
        {ticks.map(tick => <g key={tick}>
          <line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} className="ch-grid" />
          <text x={left - 6} y={y(tick) + 4} className="ch-axis" textAnchor="end">{num.format(tick)}</text>
        </g>)}
        {points.map((point, index) => index % labelEvery === 0 && (
          <text key={point.at} x={x(index)} y={height - 8} className="ch-axis" textAnchor="middle">{day.format(point.at)}</text>
        ))}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={top} y2={height - bottom} className="ch-crosshair" />}
        {/* pathLength 1 lets the CSS draw the line whatever its size; the key redraws it when the filter changes. */}
        <path key={path} d={path} pathLength={1} className="ch-line" />
        {values.map((value, index) => (
          <circle key={points[index].at} cx={x(index)} cy={y(value)} r={hover === index ? 5.5 : 4}
            className={points[index].victory ? 'ch-dot' : 'ch-dot ch-dot-loss'} />
        ))}
        {/* Hit targets wider than the dots. */}
        {points.map((point, index) => (
          <rect key={point.at} x={x(index) - slot / 2} y={top} width={Math.max(slot, 8)} height={height - top - bottom}
            fill="transparent" onMouseEnter={() => setHover(index)} onFocus={() => setHover(index)} tabIndex={0}
            aria-label={`${when.format(point.at)}: ${num.format(values[index])}`} />
        ))}
      </svg>
      {shown && hover !== null && (
        <div className="ch-tip" style={{ left: `${(x(hover) / width) * 100}%` }} role="status">
          <strong>{num.format(values[hover])}</strong> <small>{label.toLowerCase()}</small>
          <span>{when.format(shown.at)} · {shown.dungeon || 'Sin nombre'}</span>
          <span>{shown.victory ? 'Victoria' : 'Derrota'}{shown.turns ? ` · ${shown.turns} turnos` : ''}</span>
        </div>
      )}
      <figcaption>Cada punto es un combate · punto relleno: victoria · punto hueco: derrota</figcaption>
    </figure>
  );
}
