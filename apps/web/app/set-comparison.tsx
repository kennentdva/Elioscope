import { ArrowLeftRight, X } from 'lucide-react';
import { auditGear } from './gear-audit-logic';
import { slotNames, type Stats } from './builder-data';
import { fmt } from './builder-logic';
import { WakfuCharacteristicIcon } from './wakfu-icons';

const statsRows: { label: string; icon: string; value: (stats: Stats) => number; unit?: string }[] = [
  { label: 'PA', icon: 'AP', value: stats => stats.ap },
  { label: 'PM', icon: 'MP', value: stats => stats.mp },
  { label: 'Crítico', icon: 'FEROCITY', value: stats => stats.critical, unit: '%' },
  { label: 'Resistencia mínima', icon: 'RES_IN_PERCENT', value: stats => Math.min(...stats.resistance) },
];

export function SetComparison({
  equipped, current, proposal, compatible, name, onRemove,
}: {
  equipped: Record<number, number>;
  current: Stats | null;
  proposal?: { items: { item_id: number; slot: number }[]; stats: Stats };
  compatible: boolean;
  name: (id: number) => string;
  onRemove: (slot: number) => void;
}) {
  const proposed = new Map(proposal?.items.map(item => [item.slot, item.item_id]));
  const equippedCount = Object.keys(equipped).length;
  const slots = [...new Set([...Object.keys(equipped).map(Number), ...proposed.keys()])].sort((a, b) => a - b);
  const changed = proposal ? slots.filter(slot => equipped[slot] !== proposed.get(slot)).length : 0;
  const audit = auditGear(equipped, current, compatible && proposal ? proposal.stats : null);
  return (
    <section className="panel set-comparison" aria-label="Comparar equipo actual y propuesta">
      <div className="section-heading">
        <div>
          <h2><ArrowLeftRight size={18} /> Comparar equipo</h2>
          {(current || proposal) && <p>Base, características y piezas registradas</p>}
        </div>
      </div>
      {equippedCount > 0 && (audit.score !== null || audit.empty.length > 0) && (
        <div className="gear-audit" aria-label="Resumen del equipo">
          {audit.score !== null && (
            <p className="gear-audit-score" data-level={audit.score >= 95 ? 'top' : audit.score >= 75 ? 'ok' : 'low'}>
              <b>{audit.score} %</b>
              <span>{audit.score >= 95 ? 'Tu equipo ya rinde como la propuesta.' : `de lo que da la propuesta.${audit.short.length ? ` Falta sobre todo: ${audit.short.map(row => row.label).join(', ')}.` : ''}`}</span>
            </p>
          )}
          {audit.empty.length > 0 && <p className="gear-audit-empty">Huecos vacíos: {audit.empty.join(', ')}.</p>}
        </div>
      )}
      {!equippedCount && <p className="callout">Pulsa Equipar en el catálogo para registrar las piezas que ya llevas.</p>}
      {equippedCount > 0 && !current && (
        <p className="callout">Las estadísticas actuales quedan pendientes. Revisa el nivel, las ranuras y que cada pieza tenga una ficha en el catálogo activo.</p>
      )}
      {proposal && !compatible && <p className="callout">La propuesta se guardó con otro catálogo o nivel. Vuelve a calcular para comparar las estadísticas.</p>}
      {(current || proposal) && (
        <table className="set-stats" aria-label="Estadísticas base, de equipo y características">
          <thead><tr><th scope="col">Estadística</th><th scope="col">Actual</th><th scope="col">Propuesta</th><th scope="col">Cambio</th></tr></thead>
          <tbody>
            {statsRows.map(row => {
              const before = current ? row.value(current) : null;
              const after = proposal ? row.value(proposal.stats) : null;
              const delta = compatible && before !== null && after !== null ? after - before : null;
              return (
                <tr key={row.label}>
                  <th scope="row" title={row.label === 'Resistencia mínima' ? 'Puntos planos del elemento con menor resistencia.' : undefined}><WakfuCharacteristicIcon code={row.icon} size={15} /> {row.label}</th>
                  <td>{before === null ? '—' : `${fmt(before)}${row.unit ?? ''}`}</td>
                  <td>{after === null ? '—' : `${fmt(after)}${row.unit ?? ''}`}</td>
                  <td data-delta={delta === null ? undefined : Math.sign(delta)}>{delta === null ? '—' : `${delta > 0 ? '+' : ''}${fmt(delta)}${row.unit === '%' ? ' pp' : ''}`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {slots.length > 0 && (
        <details className="set-comparison-slots">
          <summary>{proposal ? `Ver piezas por ranura · ${changed} ${changed === 1 ? 'cambio' : 'cambios'}` : 'Ver equipo registrado'}</summary>
          <ul>
            {slots.map(slot => {
              const actual = equipped[slot];
              const next = proposed.get(slot);
              return (
                <li key={slot}>
                  <div className="item-info">
                    <strong>{slotNames[slot]}</strong>
                    <small>Actual · {actual ? name(actual) : 'Vacío'}</small>
                    {proposal && <small>Propuesta · {next ? name(next) : 'Vacío'}</small>}
                  </div>
                  {actual && (
                    <button type="button" className="icon-button" title="Quitar del equipo actual"
                      aria-label={`Quitar ${name(actual)} de ${slotNames[slot]}`} onClick={() => onRemove(slot)}><X size={16} /></button>
                  )}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </section>
  );
}
