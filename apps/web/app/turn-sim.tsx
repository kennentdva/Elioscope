'use client';

import { History, Swords } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { loadEngine } from './builder-data';
import { fmt } from './builder-logic';
import type { CharacterSheet } from './character-sheet-logic';
import { computeAttackMetrics } from './combat-logic';
import { usePersistedState } from './persisted-state';
import type { NativeFight } from './combat-native';
import { spellBaseDamage, spellLayout, type StoredRead } from './reader-logic';
import { turnResult, typicalCasts, type TurnCast } from './turn-sim-logic';

type DeckSpell = { spell: number; name: string; element: number };

const baseKey = (spell: number) => `elioscope.spell-base.${spell}`;
const apKey = (spell: number) => `elioscope.spell-ap.${spell}`;
const stored = (key: string) => (typeof localStorage === 'undefined' ? '' : localStorage.getItem(key) ?? '');
const positive = (text: string, max: number) => {
  const value = Number(text);
  return value > 0 && value <= max ? value : null;
};

/**
 * Baraja › «Mi turno»: how many times each active spell is cast this turn, and the damage that
 * turn is expected to do with this build. Base damage is shared with the one-spell calculator.
 */
export function TurnSim({ spells, reads, sheet, fights = [], character }: {
  spells: DeckSpell[]; reads: StoredRead; sheet: CharacterSheet; fights?: NativeFight[]; character?: string;
}) {
  const [engine, setEngine] = useState<Awaited<ReturnType<typeof loadEngine>> | null>(null);
  useEffect(() => { let live = true; loadEngine().then(value => { if (live) setEngine(value); }).catch(() => {}); return () => { live = false; }; }, []);
  const [casts, setCasts] = usePersistedState<Record<string, number>>('turn.casts', {});
  const [resistance, setResistance] = usePersistedState('turn.resistance', 40);
  const [rear, setRear] = usePersistedState('turn.rear', false);
  const [distance, setDistance] = usePersistedState('turn.distance', false);
  // Base damage and AP cost per spell: what the player typed, else what the reader read in the game.
  const [drafts, setDrafts] = useState<Record<number, { base: string; ap: string }>>({});
  useEffect(() => {
    setDrafts(Object.fromEntries(spells.map(({ spell }) => {
      const read = reads[spell];
      const layout = read ? spellLayout(read.lines) : undefined;
      const readBase = layout ? spellBaseDamage(layout.effects) : undefined;
      return [spell, {
        base: stored(baseKey(spell)) || (readBase !== undefined ? String(readBase) : ''),
        ap: stored(apKey(spell)) || (layout?.ap !== undefined ? String(layout.ap) : ''),
      }];
    })));
  }, [spells, reads]);
  const setDraft = (spell: number, field: 'base' | 'ap', value: string) => {
    setDrafts(current => ({ ...current, [spell]: { ...(current[spell] ?? { base: '', ap: '' }), [field]: value } }));
    try { localStorage.setItem(field === 'base' ? baseKey(spell) : apKey(spell), value); } catch { /* only this session */ }
  };

  const mastery = (element: number, critical: boolean) => {
    const elemental = element >= 0 ? sheet.mastery[element] ?? 0 : Math.max(0, ...sheet.mastery);
    return elemental + (sheet.values[distance ? 'mastery_distance' : 'mastery_melee'] ?? 0)
      + (rear ? sheet.values.mastery_rear ?? 0 : 0) + (critical ? sheet.values.mastery_critical ?? 0 : 0);
  };
  const hit = (base: number, element: number, critical: boolean): number | null => {
    if (!engine) return null;
    try {
      return computeAttackMetrics(engine, { baseDamage: base, mastery: mastery(element, critical), finalDamagePercent: sheet.values.damage_final ?? 0,
        position: rear ? 'rear' : 'front', critical, targetResistancePercent: resistance, observedDamage: null }).expectedDamage;
    } catch { return null; }
  };

  const rows: TurnCast[] = spells.map(({ spell, name, element }) => {
    const draft = drafts[spell] ?? { base: '', ap: '' };
    const base = positive(draft.base, 100_000);
    return {
      spell, name,
      ap: positive(draft.ap, 20),
      casts: casts[spell] ?? 0,
      normal: base === null ? null : hit(base, element, false),
      critical: base === null ? null : hit(base, element, true),
    };
  });
  const typical = useMemo(() => typicalCasts(fights, spells.map(entry => entry.name), character), [fights, spells, character]);
  const useTypical = () => setCasts(Object.fromEntries(spells.map(({ spell, name }) => [spell, typical.casts[name] ?? 0])));
  const apBudget = sheet.values.ap ?? 0;
  const result = turnResult(rows, apBudget, sheet.values.critical ?? 0);

  if (!spells.length) return null;
  return (
    <details className="turn-sim">
      <summary><Swords size={14} aria-hidden="true" /> Mi turno: daño esperado con esta build</summary>
      <div className="turn-sim-options">
        <label className="field compact-field"><span>Resistencia del enemigo (%)</span>
          <input type="number" min={-100} max={90} value={resistance} onChange={event => setResistance(Math.max(-100, Math.min(90, Number(event.target.value) || 0)))} /></label>
        <label className="check"><input type="checkbox" checked={distance} onChange={event => setDistance(event.target.checked)} /> A distancia</label>
        <label className="check"><input type="checkbox" checked={rear} onChange={event => setRear(event.target.checked)} /> Por la espalda</label>
        {typical.turns > 0 && Object.keys(typical.casts).length > 0 && (
          <button type="button" className="button ghost compact" onClick={useTypical}
            title={`Media de los ${typical.turns} turnos de ${character || 'tu personaje'} en los combates guardados`}>
            <History size={13} aria-hidden="true" /> Como en mis combates ({typical.turns} turnos)
          </button>
        )}
      </div>
      <table className="turn-sim-table">
        <thead><tr><th>Hechizo</th><th>Daño base</th><th>PA</th><th>Veces</th><th>Golpe</th></tr></thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.spell}>
              <th scope="row">{row.name}</th>
              <td><input type="number" min={1} max={100000} inputMode="numeric" aria-label={`Daño base de ${row.name}`}
                value={drafts[row.spell]?.base ?? ''} onChange={event => setDraft(row.spell, 'base', event.target.value)} /></td>
              <td><input type="number" min={0} max={20} inputMode="numeric" aria-label={`PA de ${row.name}`}
                value={drafts[row.spell]?.ap ?? ''} onChange={event => setDraft(row.spell, 'ap', event.target.value)} /></td>
              <td><input type="number" min={0} max={9} inputMode="numeric" aria-label={`Veces que lanzas ${row.name}`}
                value={row.casts || ''} placeholder="0" onChange={event => setCasts({ ...casts, [row.spell]: Math.max(0, Math.min(9, Math.floor(Number(event.target.value) || 0))) })} /></td>
              <td>{row.normal === null ? '–' : `${fmt(Math.round(row.normal))} / ${fmt(Math.round(row.critical ?? 0))}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="turn-sim-total" role="status">
        <b>{fmt(result.expected)}</b> de daño esperado ({fmt(result.floor)} sin críticos · {fmt(result.ceiling)} todo crítico)
        · <b>{result.ap}</b> de {apBudget} PA{result.overBudget > 0 && <span className="sheet-warning"> · te faltan {result.overBudget} PA</span>}
      </p>
      {result.missing.length > 0 && <p className="hint">Falta el daño base o los PA de: {result.missing.join(', ')}. Míralos en el hechizo en Wakfu o pasa el ratón por él con el modo lector encendido.</p>}
      <small className="hint">Golpe normal / crítico contra {resistance} % de resistencia, con {sheet.values.critical ?? 0} % de crítico. Sin efectos condicionales, estados ni bonus de combo.</small>
    </details>
  );
}
