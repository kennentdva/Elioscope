'use client';

import { ArrowLeft, ArrowRight, BookOpen, Calculator, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { loadEngine } from './builder-data';
import { fmt } from './builder-logic';
import { spellLimit, type BuildDeck } from './build-deck';
import type { CharacterSheet } from './character-sheet-logic';
import { computeAttackMetrics } from './combat-logic';
import { BREED_NAMES, wakfuClassKey, WakfuElementIcon } from './wakfu-icons';

type Spell = { id: number; aliases: string[] };
type SpellIndex = { classes: Record<string, Record<string, string>> };
type SpellNotes = Record<string, string>;

const blankDeck: BuildDeck = { spells: [], passives: [] };
const elementLabels = ['Fuego', 'Agua', 'Tierra', 'Aire'];
const elementKeys = ['fire', 'water', 'earth', 'air'] as const;
const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es').trim();
const label = (spell: Spell | undefined, id?: number) => spell?.aliases[0] ?? `Hechizo ${id ?? ''}`;

function SpellIcon({ id }: { id: number }) {
  return <img className="workbench-spell-icon" width={32} height={32} alt="" loading="lazy"
    src={`https://static.ankama.com/wakfu/portal/game/spell/${id}.png`} />;
}

export function ForgeSpells({ job, deck = blankDeck, onJob, onDeck, sheet, ready }: {
  job?: number;
  deck?: BuildDeck;
  onJob: (job?: number) => void;
  onDeck: (deck: BuildDeck) => void;
  sheet: CharacterSheet;
  ready: boolean;
}) {
  const [catalog, setCatalog] = useState<SpellIndex | null>(null);
  const [notes, setNotes] = useState<SpellNotes | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<{ job: number | undefined; id: number } | null>(null);
  const [destination, setDestination] = useState<keyof BuildDeck>('spells');
  const [jobChange, setJobChange] = useState<{ id?: number }>();

  useEffect(() => {
    let live = true;
    void import('../../desktop/src-tauri/data/spell-icons-catalog.json')
      .then(module => { if (live) setCatalog(module.default); })
      .catch(() => { if (live) setError('El índice local de hechizos no está disponible.'); });
    void import('../../desktop/src-tauri/data/spell-descriptions-es.json')
      .then(module => { if (live) setNotes(module.default); }).catch(() => {});
    return () => { live = false; };
  }, []);

  const spells = useMemo(() => {
    const key = wakfuClassKey(job);
    const groups = new Map<number, Spell>();
    if (catalog && key) {
      for (const [name, icon] of Object.entries({ ...catalog.classes[key], ...catalog.classes.commun })) {
        const id = Number(icon);
        if (!Number.isSafeInteger(id) || id <= 0) continue;
        const entry = groups.get(id) ?? { id, aliases: [] };
        entry.aliases.push(name);
        groups.set(id, entry);
      }
    }
    return groups;
  }, [catalog, job]);
  const needle = normalize(query);
  const visible = [...spells.values()].filter(spell => !needle || spell.aliases.some(alias => alias.includes(needle)) || String(spell.id) === needle);
  const selectedIds = new Set([...deck.spells, ...deck.passives]);
  const active = selected?.job === job && selected
    ? spells.get(selected.id) ?? (selectedIds.has(selected.id) ? { id: selected.id, aliases: [] } : undefined)
    : undefined;
  const lane = active && deck.spells.includes(active.id) ? 'spells' : active && deck.passives.includes(active.id) ? 'passives' : undefined;
  const activeIndex = lane && active ? deck[lane].indexOf(active.id) : -1;
  const limit = destination === 'spells' ? spellLimit(job) : 6;

  function moveSpell(direction: -1 | 1) {
    if (!lane) return;
    const values = [...deck[lane]];
    const target = activeIndex + direction;
    if (activeIndex < 0 || target < 0 || target >= values.length) return;
    [values[activeIndex], values[target]] = [values[target], values[activeIndex]];
    onDeck({ ...deck, [lane]: values });
  }

  return (
    <section className="panel workbench-spells" aria-label="Baraja de hechizos">
      <header className="workbench-spell-head">
        <h2><BookOpen size={18} /> Baraja de hechizos</h2>
        <label className="field compact-field"><span>Clase de la baraja</span>
          <select disabled={!ready} value={job ?? ''} onChange={event => {
            const id = Number(event.target.value) || undefined;
            if (selectedIds.size) setJobChange({ id });
            else onJob(id);
          }}>
            <option value="">Elige una clase</option>
            {Object.entries(BREED_NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      </header>
      {jobChange && <div className="workbench-confirm" role="alert">
        <span>Cambiar la clase vacía la baraja de este set.</span>
        <button type="button" className="button ghost compact" onClick={() => setJobChange(undefined)}>Cancelar</button>
        <button type="button" className="button secondary compact" onClick={() => { onJob(jobChange.id); setJobChange(undefined); }}>Cambiar clase</button>
      </div>}
      {error && <p className="callout" role="alert">{error}</p>}
      {job && <>
        <div className="workbench-deck-lanes">
          {(['spells', 'passives'] as const).map(kind => (
            <section className="workbench-deck-lane" key={kind}>
              <button type="button" className="button ghost compact" aria-pressed={destination === kind} onClick={() => setDestination(kind)}>
                {kind === 'spells' ? job === 20 ? 'Hechizos de Belíade' : 'Activos' : 'Pasivas'} · {deck[kind].length}/{kind === 'spells' ? spellLimit(job) : 6}
              </button>
              <div className="workbench-deck-icons">
                {deck[kind].map(id => <button type="button" key={id} title={label(spells.get(id), id)}
                  aria-label={`Ver ${label(spells.get(id), id)} en la baraja`} aria-pressed={active?.id === id} onClick={() => setSelected({ job, id })}>
                  <SpellIcon id={id} />
                </button>)}
                {!deck[kind].length && <small>Vacío</small>}
              </div>
            </section>
          ))}
        </div>
        <label className="field compact-field"><span>Buscar hechizo o pasiva</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <small className="hint">Elige si añades un activo o una pasiva. El índice local aporta nombres e iconos. Los desbloqueos y los efectos de la baraja se revisan en el juego.</small>
        <div className="workbench-spell-library">
          {visible.map(spell => <button type="button" key={spell.id} title={spell.aliases.join(' · ')} aria-pressed={active?.id === spell.id}
            onClick={() => setSelected({ job, id: spell.id })}><SpellIcon id={spell.id} /><span>{label(spell)}{selectedIds.has(spell.id) ? ' ✓' : ''}</span></button>)}
          {!visible.length && <p className="hint">{catalog ? 'No hay resultados para esa búsqueda.' : 'Cargando hechizos…'}</p>}
        </div>
        {active && <div className="workbench-spell-detail">
          <strong>{label(active, active.id)}</strong>
          {notes && <p>{active.aliases.map(alias => notes[alias]).find(Boolean) ?? 'Descripción sin verificar en el índice local.'}</p>}
          {lane ? <div className="sheet-actions">
            <button type="button" className="icon-button" aria-label="Mover hechizo a la izquierda" disabled={!ready || activeIndex <= 0} onClick={() => moveSpell(-1)}><ArrowLeft size={14} /></button>
            <button type="button" className="icon-button" aria-label="Mover hechizo a la derecha" disabled={!ready || activeIndex >= deck[lane].length - 1} onClick={() => moveSpell(1)}><ArrowRight size={14} /></button>
            <button type="button" className="button ghost compact" disabled={!ready}
              onClick={() => onDeck({ ...deck, [lane]: deck[lane].filter(id => id !== active.id) })}><X size={14} /> Quitar de la baraja</button>
          </div> : <button type="button" className="button secondary compact" disabled={!ready || deck[destination].length >= limit}
            onClick={() => onDeck({ ...deck, [destination]: [...deck[destination], active.id] })}><Plus size={15} /> {destination === 'spells' ? 'Añadir como activo' : 'Añadir como pasiva'}</button>}
        </div>}
      </>}
      <DamageEstimate sheet={sheet} />
    </section>
  );
}

function DamageEstimate({ sheet }: { sheet: CharacterSheet }) {
  const [base, setBase] = useState('');
  const [resistance, setResistance] = useState('0');
  const [element, setElement] = useState(0);
  const [position, setPosition] = useState<'front' | 'side' | 'rear'>('front');
  const [distance, setDistance] = useState(false);
  const [critical, setCritical] = useState(false);
  const [answer, setAnswer] = useState<{ input: string; value: string }>();
  const valid = Number(base) > 0 && Number(base) <= 100_000 && resistance !== '' && Number(resistance) >= -100 && Number(resistance) <= 90;
  const mastery = sheet.mastery[element] + (sheet.values[distance ? 'mastery_distance' : 'mastery_melee'] ?? 0)
    + (position === 'rear' ? sheet.values.mastery_rear ?? 0 : 0) + (critical ? sheet.values.mastery_critical ?? 0 : 0);
  const finalDamagePercent = sheet.values.damage_final ?? 0;
  const input = JSON.stringify([base, resistance, element, position, distance, critical, mastery, finalDamagePercent]);

  return (
    <details className="forge-advanced workbench-damage">
      <summary><Calculator size={14} /> Estimar daño con este set</summary>
      <form onSubmit={async event => {
        event.preventDefault();
        if (!valid) return;
        try {
          const result = computeAttackMetrics(await loadEngine(), { baseDamage: Number(base), mastery, finalDamagePercent,
            position, critical, targetResistancePercent: Number(resistance), observedDamage: null });
          setAnswer({ input, value: result.expectedDamage === null ? 'El motor no pudo calcular este golpe.' : `${fmt(Math.round(result.expectedDamage))} de daño estimado` });
        } catch { setAnswer({ input, value: 'El motor de cálculo no está disponible.' }); }
      }}>
        <label className="field"><span>Daño base normal</span><input type="number" required min={1} max={100000} value={base} onChange={event => setBase(event.target.value)} /></label>
        <label className="field"><span>Resistencia objetivo (%)</span><input type="number" required min={-100} max={90} value={resistance} onChange={event => setResistance(event.target.value)} /></label>
        <label className="field"><span>Elemento</span><select value={element} onChange={event => setElement(Number(event.target.value))}>
          {elementLabels.map((name, i) => <option value={i} key={name}>{name}</option>)}
        </select></label>
        <label className="field"><span>Posición</span><select value={position} onChange={event => setPosition(event.target.value as typeof position)}>
          <option value="front">Frente</option><option value="side">Lateral</option><option value="rear">Espalda</option>
        </select></label>
        <label className="check"><input type="checkbox" checked={distance} onChange={event => setDistance(event.target.checked)} /> A distancia</label>
        <label className="check"><input type="checkbox" checked={critical} onChange={event => setCritical(event.target.checked)} /> Crítico</label>
        <button type="submit" className="button secondary compact" disabled={!valid}>Calcular</button>
      </form>
      <p className="hint"><WakfuElementIcon element={elementKeys[element]} size={14} /> {fmt(mastery)} de dominio aplicable · {finalDamagePercent} % daños infligidos. El cálculo excluye efectos condicionales y los modificadores del objetivo.</p>
      <output aria-live="polite">{answer?.input === input ? answer.value : ''}</output>
    </details>
  );
}
