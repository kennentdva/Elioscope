'use client';

import { describePassiveStats, passiveStats } from './passive-stats';
import { ArrowLeft, ArrowRight, BookOpen, Calculator, Check, ClipboardCopy, ClipboardPaste, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { loadEngine } from './builder-data';
import { fmt } from './builder-logic';
import { decodeDeckCode, deckSpellTable, encodeDeckCode, spellLimit, type BuildDeck, type DeckSpellRow } from './build-deck';
import deckIdsJson from './spell-deck-ids.json';

const deckIds = deckIdsJson as unknown as Record<string, DeckSpellRow[]>;
type LibraryRow = { icon: number; spell: number; name: string; kind: string; element: number };
import type { CharacterSheet } from './character-sheet-logic';
import { computeAttackMetrics } from './combat-logic';
import { BREED_NAMES, wakfuClassKey, WakfuCharacteristicIcon, WakfuElementIcon } from './wakfu-icons';
import { ReaderToggle } from './reader-toggle';
import { TurnSim } from './turn-sim';
import type { NativeFight } from './combat-native';
import { spellLayout, storedSpellReads, type StoredRead } from './reader-logic';

type SpellIndex = { classes: Record<string, Record<string, string>> };
type SpellNotes = Record<string, string>;

const blankDeck: BuildDeck = { spells: [], passives: [] };
const elementLabels = ['Fuego', 'Agua', 'Tierra', 'Aire'];
const elementKeys = ['fire', 'water', 'earth', 'air'] as const;
const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es').trim();

function SpellIcon({ id, name = '' }: { id: number; name?: string }) {
  const [missing, setMissing] = useState(false);
  // Some new spells have no picture on Ankama's portal yet: show their initials instead of a broken image.
  if (missing) return <span className="workbench-spell-icon spell-initials" aria-hidden="true">{name.split(/\s+/).map(word => word[0]).join('').slice(0, 2)}</span>;
  return <img className="workbench-spell-icon" width={32} height={32} alt="" loading="lazy" onError={() => setMissing(true)}
    src={`https://static.ankama.com/wakfu/portal/game/spell/${id}.png`} />;
}

export function ForgeSpells({ job, deck = blankDeck, onJob, onDeck, sheet, ready, level = 200, fights = [], character }: {
  level?: number;
  /** Fights saved by the desktop, for «Mi turno» (how often each spell is cast). */
  fights?: NativeFight[];
  /** In-game name of the build's character. */
  character?: string;
  job?: number;
  deck?: BuildDeck;
  onJob: (job?: number) => void;
  onDeck: (deck: BuildDeck) => void;
  sheet: CharacterSheet;
  ready: boolean;
}) {
  const [catalog, setCatalog] = useState<SpellIndex | null>(null);
  const [notes, setNotes] = useState<SpellNotes | null>(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<{ job: number | undefined; id: number } | null>(null);
  const [destination, setDestination] = useState<keyof BuildDeck>('spells');
  const [jobChange, setJobChange] = useState<{ id?: number }>();
  const [draft, setDraft] = useState<string>();
  const [codeNote, setCodeNote] = useState('');

  useEffect(() => {
    let live = true;
    void import('../../desktop/src-tauri/data/spell-icons-catalog.json')
      .then(module => { if (live) setCatalog(module.default); }).catch(() => {});
    void import('../../desktop/src-tauri/data/spell-descriptions-es.json')
      .then(module => { if (live) setNotes(module.default); }).catch(() => {});
    return () => { live = false; };
  }, []);

  const classKey = wakfuClassKey(job);
  const table = useMemo(() => deckSpellTable(deckIds, classKey ?? ''), [classKey]);
  // Aliases per icon, only to find the description of a spell.
  const aliases = useMemo(() => {
    const out = new Map<number, string[]>();
    if (catalog && classKey) for (const [name, icon] of Object.entries({ ...catalog.classes[classKey], ...catalog.classes.commun })) {
      const id = Number(icon);
      out.set(id, [...out.get(id) ?? [], name]);
    }
    return out;
  }, [catalog, classKey]);
  const library = useMemo(() => {
    const row = ([spell, icon, name, kind = 'e', element = -1]: DeckSpellRow): LibraryRow => ({ spell, icon, name, kind, element });
    const own = (deckIds[classKey ?? ''] ?? []).map(row);
    return {
      elemental: own.filter(spell => spell.kind === 'e').sort((a, b) => a.element - b.element || a.spell - b.spell),
      neutral: own.filter(spell => spell.kind === 'n'),
      passive: own.filter(spell => spell.kind === 'p'),
      // Belíade can't equip the common passives in the game.
      common: classKey === 'bellaphone' ? [] : (deckIds.commun ?? []).map(row),
    };
  }, [classKey]);
  const byIcon = useMemo(() => new Map([...library.elemental, ...library.neutral, ...library.passive, ...library.common].map(spell => [spell.icon, spell])), [library]);
  const [texts, setTexts] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    let live = true;
    const base = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/+$/, '');
    fetch(`${base}/engine/spell-deck-text.json`).then(response => response.ok ? response.json() : null)
      .then(value => { if (live) setTexts(value); }).catch(() => {});
    return () => { live = false; };
  }, []);
  // Reader mode: texts read from the game's own spell box, with this character's numbers.
  const [reads, setReads] = useState<StoredRead>({});
  useEffect(() => {
    setReads(storedSpellReads());
    const refresh = () => setReads(storedSpellReads());
    window.addEventListener('elioscope:spell-read', refresh);
    return () => window.removeEventListener('elioscope:spell-read', refresh);
  }, []);
  const [hovered, setHovered] = useState<number>();
  const describe = (icon: number) => {
    const spell = table.byIcon.get(icon)?.spell;
    return (spell !== undefined ? texts?.[spell] : undefined)
      ?? (aliases.get(icon) ?? []).map(alias => notes?.[alias]).find(Boolean) ?? 'Sin descripción en los textos del juego.';
  };
  const nameOf = (icon: number) => table.byIcon.get(icon)?.name ?? `Hechizo ${icon}`;
  // Active spells that hit (not passives), for «Mi turno».
  const turnSpells = useMemo(() => deck.spells.filter(icon => byIcon.get(icon)?.kind !== 'p').map(icon => ({
    spell: table.byIcon.get(icon)?.spell ?? icon, name: table.byIcon.get(icon)?.name ?? `Hechizo ${icon}`, element: byIcon.get(icon)?.element ?? -1,
  })), [deck.spells, table, byIcon]);
  const needle = normalize(query);
  const shown = (rows: LibraryRow[]) => rows.filter(row => !needle || normalize(row.name).includes(needle));
  const inDeck = new Set([...deck.spells, ...deck.passives]);
  const activeSlots = spellLimit(job);
  const active = hovered ?? (selected?.job === job && selected ? selected.id : undefined);
  const lane = active !== undefined && deck.spells.includes(active) ? 'spells' : active !== undefined && deck.passives.includes(active) ? 'passives' : undefined;
  const activeIndex = lane && active !== undefined ? deck[lane].indexOf(active) : -1;
  const code = job ? encodeDeckCode(deck, table, activeSlots, job === 20) : '';

  function moveSpell(direction: -1 | 1) {
    if (!lane) return;
    const values = [...deck[lane]];
    const target = activeIndex + direction;
    if (activeIndex < 0 || target < 0 || target >= values.length) return;
    [values[activeIndex], values[target]] = [values[target], values[activeIndex]];
    onDeck({ ...deck, [lane]: values });
  }
  function pick(icon: number) {
    setSelected({ job, id: icon });
    const room = destination === 'spells' ? activeSlots : 6;
    if (!inDeck.has(icon) && deck[destination].length < room && ready) onDeck({ ...deck, [destination]: [...deck[destination], icon] });
  }
  function applyCode(text: string) {
    try {
      const { deck: next, unknown } = decodeDeckCode(text, table, activeSlots);
      onDeck(next);
      setDraft(undefined);
      setCodeNote(unknown.length
        ? `Baraja aplicada. ${unknown.length} hechizo${unknown.length > 1 ? 's' : ''} no son de esta clase o Elioscope aún no los conoce (${unknown.join(', ')}).`
        : 'Baraja aplicada.');
    } catch (error) {
      setCodeNote(error instanceof Error ? error.message : String(error));
    }
  }
  const slots = (kind: keyof BuildDeck, size: number) => Array.from({ length: size }, (_, i) => {
    const icon = deck[kind][i];
    return icon === undefined
      ? <button type="button" key={`empty-${i}`} className="deck-slot" data-empty="true" disabled={!ready}
        aria-pressed={destination === kind} aria-label={kind === 'spells' ? 'Casilla de hechizo activo vacía' : 'Casilla de pasivo vacía'}
        title="Elige un hechizo de la biblioteca para ponerlo aquí" onClick={() => setDestination(kind)}>+</button>
      : <button type="button" key={icon} className="deck-slot" title={`${nameOf(icon)}: ${describe(icon)}`} aria-label={`Ver ${nameOf(icon)} en la baraja`}
        onPointerEnter={() => setHovered(icon)} onPointerLeave={() => setHovered(undefined)}
        aria-pressed={active === icon} onClick={() => { setDestination(kind); setSelected({ job, id: icon }); }}><SpellIcon id={icon} name={nameOf(icon)} /></button>;
  });
  const libraryGrid = (rows: LibraryRow[]) => (
    <div className="deck-library-grid">
      {rows.map(row => <button type="button" key={row.icon} className="deck-slot" data-owned={inDeck.has(row.icon)} title={`${row.name}: ${describe(row.icon)}`}
        onPointerEnter={() => setHovered(row.icon)} onPointerLeave={() => setHovered(undefined)}
        aria-label={`${row.name}${inDeck.has(row.icon) ? ' (en la baraja)' : ''}`} aria-pressed={active === row.icon} onClick={() => pick(row.icon)}>
        <SpellIcon id={row.icon} name={row.name} />{inDeck.has(row.icon) && <Check className="deck-owned" size={13} aria-hidden="true" />}
      </button>)}
    </div>
  );

  return (
    <section className="panel workbench-spells deck-window" aria-label="Baraja de hechizos">
      <header className="workbench-spell-head">
        <h2><BookOpen size={18} /> Hechizos</h2>
        <ReaderToggle />
        <label className="field compact-field"><span>Clase</span>
          <select disabled={!ready} value={job ?? ''} onChange={event => {
            const id = Number(event.target.value) || undefined;
            if (inDeck.size) setJobChange({ id });
            else onJob(id);
          }}>
            <option value="">Elige una clase</option>
            {Object.entries(BREED_NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      </header>
      {jobChange && <div className="workbench-confirm" role="alert">
        <span>Cambiar la clase vacía la baraja de esta build.</span>
        <button type="button" className="button ghost compact" onClick={() => setJobChange(undefined)}>Cancelar</button>
        <button type="button" className="button secondary compact" onClick={() => { onJob(jobChange.id); setJobChange(undefined); }}>Cambiar clase</button>
      </div>}
      {!job && <p className="sheet-note">Elige la clase para ver su biblioteca de hechizos o pega el código de baraja de Wakfu.</p>}
      {(() => {
        // Reader mode: which spells of this deck still lack the game's own text.
        const missing = [...inDeck].filter(icon => !reads[table.byIcon.get(icon)?.spell ?? -1]);
        if (!inDeck.size || !Object.keys(reads).length && !missing.length) return null;
        return missing.length
          ? <p className="sheet-note reader-missing">Sin leer del juego ({missing.length} de {inDeck.size}): {missing.map(nameOf).join(', ')}. Con el modo lector, pasa el ratón por ellos en Wakfu.</p>
          : <p className="sheet-note reader-missing">Toda la baraja tiene el texto del juego.</p>;
      })()}
      {job && <div className="deck-body">
        <div className="deck-board">
          <h3>{job === 20 ? 'Hechizos de Belíade' : 'Hechizos activos'} <small>{deck.spells.length}/{activeSlots}</small></h3>
          <div className="deck-slots" data-kind="spells">{slots('spells', activeSlots)}</div>
          <h3>Pasivos <small>{deck.passives.length}/6</small></h3>
          <div className="deck-slots" data-kind="passives">{slots('passives', 6)}</div>
          <TurnSim spells={turnSpells} reads={reads} sheet={sheet} fights={fights} character={character} />
          <div className="deck-detail" aria-live="polite">
            {active !== undefined ? <>
              <strong>{nameOf(active)}</strong>
              {(() => {
                const read = reads[table.byIcon.get(active)?.spell ?? -1];
                return read ? <div className="spell-read">
                  <SpellReadBox lines={read.lines} element={elementKeys[byIcon.get(active)?.element ?? -1]} />
                  <small className="hint">Leído del juego con el modo lector · {new Date(read.at).toLocaleDateString()}</small>
                </div> : <p>{describe(active)}</p>;
              })()}
              {(() => {
                const stats = passiveStats(table.byIcon.get(active)?.spell ?? active, level);
                return stats ? <p className="passive-stats">En la ficha (nv. {level}): <b>{describePassiveStats(stats)}</b>{deck.passives.includes(active) ? ' — ya sumado' : ' — se suma al ponerlo en la baraja'}</p>
                  : byIcon.get(active)?.kind === 'p' ? <p className="hint">Sus efectos dependen de condiciones del combate: no cambian la ficha fija.</p> : null;
              })()}
              {byIcon.get(active)?.kind !== 'p' && library.common.every(spell => spell.icon !== active)
                && <SpellHit key={active} spellId={table.byIcon.get(active)?.spell ?? active} element={byIcon.get(active)?.element ?? -1} sheet={sheet} />}
              {lane ? <div className="sheet-actions">
                <button type="button" className="icon-button" aria-label="Mover hechizo a la izquierda" disabled={!ready || activeIndex <= 0} onClick={() => moveSpell(-1)}><ArrowLeft size={14} /></button>
                <button type="button" className="icon-button" aria-label="Mover hechizo a la derecha" disabled={!ready || activeIndex >= deck[lane].length - 1} onClick={() => moveSpell(1)}><ArrowRight size={14} /></button>
                <button type="button" className="button ghost compact" disabled={!ready}
                  onClick={() => onDeck({ ...deck, [lane]: deck[lane].filter(id => id !== active) })}><X size={14} /> Quitar de la baraja</button>
              </div> : <button type="button" className="button secondary compact" disabled={!ready || deck[destination].length >= (destination === 'spells' ? activeSlots : 6)}
                onClick={() => onDeck({ ...deck, [destination]: [...deck[destination], active] })}><Plus size={15} /> {destination === 'spells' ? 'Añadir a activos' : 'Añadir a pasivos'}</button>}
            </> : <p className="sheet-note">Pulsa una casilla vacía (+) para elegir si añades un activo o un pasivo, y luego un hechizo de la biblioteca.</p>}
          </div>
        </div>
        <aside className="deck-library" aria-label="Biblioteca de hechizos">
          <header><h3>Biblioteca de hechizos</h3>
            <label className="search"><input type="search" aria-label="Buscar hechizo" placeholder="Buscar" value={query} onChange={event => setQuery(event.target.value)} /></label>
          </header>
          <p className="deck-library-target">Se añade a: <b>{destination === 'spells' ? 'activos' : 'pasivos'}</b></p>
          {library.elemental.length > 0 && <><h4>Hechizos elementales</h4>{libraryGrid(shown(library.elemental))}</>}
          {library.neutral.length > 0 && <><h4>Hechizos neutros</h4>{libraryGrid(shown(library.neutral))}</>}
          {library.passive.length > 0 && <><h4>Pasivos</h4>{libraryGrid(shown(library.passive))}</>}
          {library.common.length > 0 && <><h4>Pasivos comunes</h4>{libraryGrid(shown(library.common))}</>}
          <small className="hint">Secciones según los datos públicos de WakForge y los textos del juego: en clases recién cambiadas puede haber algún hechizo antiguo o mal colocado.</small>
        </aside>
      </div>}
      {job && <form className="charac-foot deck-code" onSubmit={event => { event.preventDefault(); if (draft !== undefined) applyCode(draft); }}>
        <label>Código de baraja:
          <input value={draft ?? code} spellCheck={false} aria-label="Código de baraja"
            onChange={event => { setDraft(event.target.value); setCodeNote(''); }} />
        </label>
        <button type="button" className="charac-icon-btn" title="Copiar el código para pegarlo en Wakfu" aria-label="Copiar código de baraja"
          onClick={async () => { try { await navigator.clipboard.writeText(code); setCodeNote('Código copiado.'); } catch { setCodeNote('No se pudo copiar: selecciónalo y pulsa Ctrl+C.'); } }}><ClipboardCopy size={15} /></button>
        <button type="button" className="charac-icon-btn" disabled={!ready} title="Pegar un código copiado en Wakfu y aplicarlo" aria-label="Pegar código de baraja"
          onClick={async () => { try { applyCode(await navigator.clipboard.readText()); } catch { setCodeNote('Pega el código en la casilla con Ctrl+V y pulsa Intro.'); } }}><ClipboardPaste size={15} /></button>
        {codeNote && <small role="status">{codeNote}</small>}
      </form>}
    </section>
  );
}

const resistanceBands = [0, 20, 40, 60, 80];

/**
 * Approximate hit of one spell with this build: the player types the spell's base damage once
 * (the game shows it in the spell tooltip; Elioscope has no spell damage table) and sees the
 * result against several enemy resistance bands, normal and critical.
 */
function SpellHit({ spellId, element, sheet }: { spellId: number; element: number; sheet: CharacterSheet }) {
  const storeKey = `elioscope.spell-base.${spellId}`;
  const [base, setBase] = useState(() => (typeof localStorage === 'undefined' ? '' : localStorage.getItem(storeKey) ?? ''));
  const [chosen, setChosen] = useState(element >= 0 ? element : 0);
  const [distance, setDistance] = useState(false);
  const [rear, setRear] = useState(false);
  const [engine, setEngine] = useState<Awaited<ReturnType<typeof loadEngine>> | null>(null);
  useEffect(() => { let live = true; loadEngine().then(value => { if (live) setEngine(value); }).catch(() => {}); return () => { live = false; }; }, []);
  const baseDamage = Number(base);
  const valid = baseDamage > 0 && baseDamage <= 100_000;
  const mastery = (critical: boolean) => sheet.mastery[chosen] + (sheet.values[distance ? 'mastery_distance' : 'mastery_melee'] ?? 0)
    + (rear ? sheet.values.mastery_rear ?? 0 : 0) + (critical ? sheet.values.mastery_critical ?? 0 : 0);
  const hit = (critical: boolean, resistance: number) => {
    if (!engine || !valid) return '–';
    try {
      const value = computeAttackMetrics(engine, { baseDamage, mastery: mastery(critical), finalDamagePercent: sheet.values.damage_final ?? 0,
        position: rear ? 'rear' : 'front', critical, targetResistancePercent: resistance, observedDamage: null }).expectedDamage;
      return value === null ? '–' : fmt(Math.round(value));
    } catch { return '–'; }
  };
  return (
    <div className="spell-hit">
      <strong><Calculator size={13} /> Cuánto pega con esta build</strong>
      <div className="spell-hit-inputs">
        <label className="field compact-field"><span>Daño base (míralo en el hechizo en Wakfu)</span>
          <input type="number" min={1} max={100000} inputMode="numeric" value={base}
            onChange={event => { setBase(event.target.value); localStorage.setItem(storeKey, event.target.value); }} /></label>
        <div className="chip-row" role="group" aria-label="Elemento del golpe">
          {elementKeys.map((key, i) => <button key={key} type="button" className="chip icon-chip" aria-pressed={chosen === i} title={elementLabels[i]}
            onClick={() => setChosen(i)}><WakfuElementIcon element={key} size={14} /></button>)}
        </div>
        <label className="check"><input type="checkbox" checked={distance} onChange={event => setDistance(event.target.checked)} /> A distancia</label>
        <label className="check"><input type="checkbox" checked={rear} onChange={event => setRear(event.target.checked)} /> Por la espalda</label>
      </div>
      {valid ? <table className="spell-hit-table">
        <thead><tr><th>Resistencia del enemigo</th>{resistanceBands.map(band => <th key={band}>{band} %</th>)}</tr></thead>
        <tbody>
          <tr><th>Normal</th>{resistanceBands.map(band => <td key={band}>{hit(false, band)}</td>)}</tr>
          <tr><th>Crítico</th>{resistanceBands.map(band => <td key={band}>{hit(true, band)}</td>)}</tr>
        </tbody>
      </table> : <p className="hint">Escribe el daño base del hechizo y verás el golpe contra enemigos de 0 % a 80 % de resistencia. Se guarda para la próxima vez.</p>}
      <small className="hint">{fmt(mastery(false))} de dominio · {sheet.values.damage_final ?? 0} % daños infligidos. Sin efectos condicionales ni estados del enemigo.</small>
    </div>
  );
}

/** A spell read from the game, laid out like its box there with the game's own icons. */
function SpellReadBox({ lines, element }: { lines: string[]; element?: string }) {
  const layout = spellLayout(lines);
  const damage = (text: string) => element && /^(Daños|Robo de vida):/.test(text)
    ? <><WakfuElementIcon element={element} size={14} /> {text}</> : text;
  return <>
    {(layout.ap !== undefined || layout.range) && <p className="spell-read-cost">
      {layout.ap !== undefined && <span><WakfuCharacteristicIcon code="AP" size={14} alt="PA" /> {layout.ap} PA</span>}
      {layout.range && <span><WakfuCharacteristicIcon code="RANGE" size={14} alt="Alcance" /> Alcance {layout.range}</span>}
    </p>}
    {layout.header.map((text, index) => <p key={`h${index}`}>{text}</p>)}
    {layout.effects.length > 0 && <><h4>Efectos</h4><ul>{layout.effects.map((text, index) => <li key={index}>{damage(text)}</li>)}</ul></>}
    {layout.conditions.length > 0 && <><h4>Condiciones</h4><ul>{layout.conditions.map((text, index) => <li key={index}>{text}</li>)}</ul></>}
    {layout.description && <p className="spell-read-description">{layout.description}</p>}
  </>;
}
