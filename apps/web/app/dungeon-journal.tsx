'use client';

import { ArrowUpFromLine, BookOpen, CheckCircle2, Clock, Coins, Flame, Plus, Search, Trash2, XCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Stat } from './builder-controls';
import type { DungeonEntry } from './builder-data';
import { createDungeonEntry, currency, fmt, formatCount } from './builder-logic';

const dateTime = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function DungeonJournal({
  entries,
  onAdd,
  onDelete,
  onExport,
}: {
  entries: DungeonEntry[];
  onAdd: (entry: DungeonEntry) => Promise<void>;
  onDelete: (id: string) => void;
  onExport: () => void;
}) {
  const [dungeon, setDungeon] = useState('');
  const [stasis, setStasis] = useState('3');
  const [durationMin, setDurationMin] = useState('15');
  const [outcome, setOutcome] = useState<'victory' | 'defeat'>('victory');
  const [kamasLoot, setKamasLoot] = useState('0');
  const [notes, setNotes] = useState('');
  const [filter, setFilter] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const wins = entries.filter(entry => entry.outcome === 'victory').length;
  const totalLoot = entries.reduce((sum, entry) => sum + entry.kamas_loot, 0);
  const avgStasis = entries.length
    ? (entries.reduce((sum, entry) => sum + entry.stasis, 0) / entries.length).toFixed(1)
    : '—';

  const normalizedFilter = filter.trim().toLocaleLowerCase('es');
  const visible = entries
    .filter(entry =>
      !normalizedFilter
      || entry.dungeon.toLocaleLowerCase('es').includes(normalizedFilter)
      || entry.notes.toLocaleLowerCase('es').includes(normalizedFilter))
    .slice()
    .sort((a, b) => b.occurred_at - a.occurred_at);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setFormError('');
    try {
      const entry = createDungeonEntry({
        dungeon,
        stasis: Number(stasis),
        durationMin: Number(durationMin),
        outcome,
        kamasLoot: Number(kamasLoot || '0'),
        notes,
      });
      await onAdd(entry);
      setDungeon('');
      setNotes('');
      setKamasLoot('0');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="section-stack">
      <div className="stats-grid market-stats">
        <Stat icon={<BookOpen size={15} />} label="Carreras" value={fmt(entries.length)} detail="Diario 100% local" />
        <Stat icon={<CheckCircle2 size={15} />} label="Victorias" value={entries.length ? `${Math.round((wins / entries.length) * 100)}%` : '—'} detail={`${fmt(wins)} de ${fmt(entries.length)}`} />
        <Stat icon={<Flame size={15} />} label="Stasis medio" value={String(avgStasis)} detail="Nivel 1 a 10" />
        <Stat icon={<Coins size={15} />} label="Botín estimado" value={currency(totalLoot)} detail="Acumulado en el diario" />
      </div>

      <div className="columns">
        <section className="panel purchase">
          <div className="section-heading">
            <div>
              <h2><Plus size={19} /> Registrar carrera</h2>
              <p>Guarda runs de mazmorra, stasis y notas en tu equipo.</p>
            </div>
          </div>
          <form onSubmit={handleSubmit}>
            <label className="field">
              <span>Mazmorra</span>
              <input
                type="text"
                maxLength={80}
                required
                placeholder="Ej. Jalató Real, Nogord, Ogrest…"
                value={dungeon}
                onChange={event => setDungeon(event.target.value)}
              />
            </label>
            <div className="journal-row">
              <label className="field">
                <span>Stasis (1–10)</span>
                <input type="number" min={1} max={10} required value={stasis} onChange={event => setStasis(event.target.value)} />
              </label>
              <label className="field">
                <span>Duración (min)</span>
                <input type="number" min={0} max={999} value={durationMin} onChange={event => setDurationMin(event.target.value)} />
              </label>
              <label className="field">
                <span>Resultado</span>
                <select value={outcome} onChange={event => setOutcome(event.target.value as 'victory' | 'defeat')}>
                  <option value="victory">Victoria</option>
                  <option value="defeat">Derrota</option>
                </select>
              </label>
            </div>
            <label className="field">
              <span>Botín estimado (K)</span>
              <input type="number" min={0} step={1} value={kamasLoot} onChange={event => setKamasLoot(event.target.value)} />
            </label>
            <label className="field">
              <span>Notas (mecánicas, drops, grupo)</span>
              <input type="text" maxLength={240} placeholder="Opcional" value={notes} onChange={event => setNotes(event.target.value)} />
            </label>
            {formError && <p className="callout" role="alert">{formError}</p>}
            <div className="ledger-actions">
              <button type="submit" className="button primary" disabled={saving}>Guardar en diario</button>
              <button type="button" className="button ghost" onClick={onExport} disabled={!entries.length}>
                <ArrowUpFromLine size={15} /> Exportar JSON
              </button>
            </div>
          </form>
        </section>

        <section className="panel">
          <div className="section-heading">
            <div>
              <h2><BookOpen size={19} /> Historial de mazmorras</h2>
              <p>{formatCount(visible.length, 'entrada', 'entradas')}</p>
            </div>
          </div>
          <div className="catalog-filter journal-filter">
            <label className="search">
              <Search size={17} />
              <input
                type="search"
                aria-label="Filtrar diario de mazmorras"
                placeholder="Filtrar por mazmorra o nota"
                value={filter}
                onChange={event => setFilter(event.target.value)}
              />
            </label>
          </div>
          {visible.length ? (
            <div className="item-list">
              {visible.map(entry => (
                <div className="item" key={entry.id}>
                  <div className="item-info">
                    <div className="item-title-row">
                      <strong>{entry.dungeon}</strong>
                      <span className={entry.outcome === 'victory' ? 'tag' : 'tag quote'}>
                        {entry.outcome === 'victory' ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                        {entry.outcome === 'victory' ? 'Victoria' : 'Derrota'}
                      </span>
                      <span className="tag">S{entry.stasis}</span>
                    </div>
                    <small>
                      <Clock size={11} className="inline-icon" /> {entry.duration_min} min · {currency(entry.kamas_loot)} · {dateTime.format(entry.occurred_at)}
                    </small>
                    {entry.notes && <p className="journal-notes">{entry.notes}</p>}
                  </div>
                  <button
                    type="button"
                    className="icon-button"
                    title="Eliminar entrada"
                    aria-label={`Eliminar carrera de ${entry.dungeon}`}
                    onClick={() => onDelete(entry.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="empty">Aún no hay carreras registradas en tu diario local.</p>
          )}
        </section>
      </div>
    </div>
  );
}
