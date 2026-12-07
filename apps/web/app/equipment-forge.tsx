'use client';

import { AlertTriangle, Check, Search, SlidersHorizontal, X } from 'lucide-react';
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { EquipmentIcon, RunningJalato } from './armory';
import { slotNames, type Characteristics, type Stats } from './builder-data';
import type { CharacterSheet } from './character-sheet-logic';
import { CharacterSheetView } from './character-sheet';
import {
  equipWith, filterSetEquipment, fmt, noEquipmentFilters,
  type EquipPreview, type EquipmentFilters, type SetEquipmentRow,
} from './builder-logic';
import { WakfuCharacteristicIcon, type WakfuStatIconKey } from './wakfu-icons';

/** Wakfu rarities 0–7 with the colour family the game uses for each frame. */
export const qualities = [
  { id: 0, label: 'Común', color: 'var(--q0)' },
  { id: 1, label: 'Inusual', color: 'var(--q1)' },
  { id: 2, label: 'Raro', color: 'var(--q2)' },
  { id: 3, label: 'Mítico', color: 'var(--q3)' },
  { id: 4, label: 'Legendario', color: 'var(--q4)' },
  { id: 5, label: 'Reliquia', color: 'var(--q5)' },
  { id: 6, label: 'Recuerdo', color: 'var(--q6)' },
  { id: 7, label: 'Épico', color: 'var(--q7)' },
] as const;

const qualityStyle = (quality?: number) => (quality === undefined ? undefined
  : { '--q': qualities[quality]?.color ?? 'var(--line)' } as CSSProperties);

/** Slots in the order of Wakfu's character sheet: head to feet, then hands and extras. */
const slotOrder = [9, 6, 11, 7, 10, 8, 5, 3, 4, 1, 2, 12, 13, 14, 15];

type StatKey = 'ap' | 'mp' | 'critical' | 'resistance';
const gems: { key: StatKey; short: string; label: string; icon: WakfuStatIconKey; unit?: string }[] = [
  { key: 'ap', short: 'PA', label: 'Puntos de acción', icon: 'ap' },
  { key: 'mp', short: 'PM', label: 'Puntos de movimiento', icon: 'mp' },
  { key: 'critical', short: 'Crít.', label: 'Golpe crítico', icon: 'crit', unit: '%' },
  { key: 'resistance', short: 'Res.', label: 'Resistencia mínima (puntos planos del elemento más débil)', icon: 'res' },
];
const characteristicLabels: [keyof Omit<Characteristics, 'random_masteries' | 'random_resistances'>, string, string, string?][] = [
  ['hp', 'PdV', 'HP'], ['ap', 'PA', 'AP'], ['mp', 'PM', 'MP'], ['wp', 'PW', 'WP'], ['range', 'Alcance', 'RANGE'], ['critical', 'Golpe crítico', 'FEROCITY', '%'],
  ['block', 'Anticipación', 'BLOCK', '%'], ['dodge', 'Esquiva', 'DODGE'], ['tackle', 'Placaje', 'TACKLE'], ['initiative', 'Iniciativa', 'INIT'], ['willpower', 'Voluntad', 'WILLPOWER'],
  ['mastery_elemental', 'Dominio elemental', 'DMG_IN_PERCENT'], ['mastery_fire', 'Dominio de fuego', 'DMG_FIRE_PERCENT'], ['mastery_water', 'Dominio de agua', 'DMG_WATER_PERCENT'],
  ['mastery_earth', 'Dominio de tierra', 'DMG_EARTH_PERCENT'], ['mastery_air', 'Dominio de aire', 'DMG_AIR_PERCENT'], ['mastery_melee', 'Dominio de melé', 'MELEE_DMG'],
  ['mastery_distance', 'Dominio distancia', 'RANGED_DMG'], ['mastery_critical', 'Dominio crítico', 'CRITICAL_BONUS'], ['mastery_rear', 'Dominio espalda', 'BACKSTAB_BONUS'],
  ['mastery_berserk', 'Dominio berserker', 'BERSERK_DMG'], ['mastery_heal', 'Dominio cura', 'HEAL_IN_PERCENT'],
  ['res_elemental', 'Resistencia elemental', 'RES_IN_PERCENT'], ['res_fire', 'Resistencia al fuego', 'RES_FIRE_PERCENT'], ['res_water', 'Resistencia al agua', 'RES_WATER_PERCENT'],
  ['res_earth', 'Resistencia a la tierra', 'RES_EARTH_PERCENT'], ['res_air', 'Resistencia al aire', 'RES_AIR_PERCENT'], ['res_critical', 'Resistencia crítica', 'CRITICAL_RES'],
  ['res_rear', 'Resistencia por la espalda', 'RES_BACKSTAB'], ['armor_given', 'Armadura dada', 'ARMOR_GIVEN', '%'], ['armor_received', 'Armadura recibida', 'ARMOR_RECEIVED', '%'],
  ['wisdom', 'Sabiduría', 'WISDOM'], ['prospecting', 'Prospección', 'PROSPECTION'],
];

function CharacteristicList({ value }: { value?: Characteristics }) {
  if (!value) return null;
  const rows: { key: string; label: string; icon: string; amount: string }[] = characteristicLabels
    .flatMap(([key, label, icon, unit]) => value[key] ? [{ key, label, icon, amount: `${signed(value[key] ?? 0)}${unit ?? ''}` }] : []);
  for (const [index, spread] of (value.random_masteries ?? []).entries()) {
    rows.push({ key: `rm${index}`, label: `Dominio en ${spread.elements} ${spread.elements === 1 ? 'elemento' : 'elementos'}`, icon: 'DMG_IN_PERCENT', amount: signed(spread.value) });
  }
  for (const [index, spread] of (value.random_resistances ?? []).entries()) {
    rows.push({ key: `rr${index}`, label: `Resistencia en ${spread.elements} ${spread.elements === 1 ? 'elemento' : 'elementos'}`, icon: 'RES_IN_PERCENT', amount: signed(spread.value) });
  }
  if (!rows.length) return null;
  return (
    <dl className="sheet-characteristics">
      {rows.map(row => (
        <div key={row.key}>
          <dt><WakfuCharacteristicIcon code={row.icon} size={14} /><span>{row.label}</span></dt>
          <dd>{row.amount}</dd>
        </div>
      ))}
    </dl>
  );
}

// Flat resistance of the weakest element misleads next to the sheet's per-element view.
const listGems = gems.filter(gem => gem.key !== 'resistance');
const statValue = (stats: Stats, key: StatKey) => key === 'resistance' ? Math.min(...stats.resistance) : stats[key];
const signed = (value: number, unit = '') => `${value > 0 ? '+' : ''}${fmt(value)}${unit}`;

export type ForgeView = 'gear' | 'characteristics' | 'enchantments';

export function EquipmentForge({
  rows, slot, onSlot, search, onSearch, equipped, level, pins, ready, busy,
  name, graphics, qualityOf, characteristicsOf, pieceStats, sheetFor, preview, onEquip, onUnequip, itemTools,
  view = 'gear', onView, characteristicsView, characteristicsBadge, enchantmentsView, enchantmentsBadge, onOpenEnchantments,
}: {
  /** Rows already narrowed by slot and search. */
  rows: SetEquipmentRow[];
  slot: number;
  onSlot: (slot: number) => void;
  search: string;
  onSearch: (value: string) => void;
  equipped: Record<number, number>;
  level: number;
  pins: Record<number, number>;
  ready: boolean;
  busy: boolean;
  name: (id: number) => string;
  graphics: Map<number, number | undefined>;
  qualityOf: (id: number) => number | undefined;
  characteristicsOf: (id: number) => Characteristics | undefined;
  pieceStats: (id: number, slot: number) => Stats | undefined;
  /** The full character sheet for a set of equipped pieces. */
  sheetFor: (equipped: Record<number, number>) => CharacterSheet;
  preview: (slot: number, id: number) => EquipPreview;
  onEquip: (slot: number, id: number) => void;
  onUnequip: (slot: number) => void;
  itemTools: (row: SetEquipmentRow) => ReactNode;
  view?: ForgeView;
  onView?: (next: ForgeView) => void;
  characteristicsView?: ReactNode;
  characteristicsBadge?: string;
  enchantmentsView?: ReactNode;
  enchantmentsBadge?: string;
  onOpenEnchantments?: (slot: number) => void;
}) {
  const [filters, setFilters] = useState<EquipmentFilters>(noEquipmentFilters);
  const [showFilters, setShowFilters] = useState(false);
  const [inspected, setInspected] = useState<{ id: number; slot: number } | null>(null);
  const [hovered, setHovered] = useState<{ id: number; slot: number } | null>(null);
  const filtered = useMemo(() => filterSetEquipment(rows, filters), [rows, filters]);
  const activeFilters = Number(filters.minLevel !== null) + Number(filters.maxLevel !== null)
    + Number(filters.qualities.length > 0) + Number(filters.stat !== 'any');
  const find = (target: { id: number; slot: number } | null) => target
    ? rows.find(row => row.id === target.id && row.slot === target.slot) : undefined;
  // The piece under the pointer wins; when the list changed under it, the clicked one stays.
  const focusRow = view === 'gear' ? (find(hovered) ?? find(inspected)) : undefined;
  const focusPreview = focusRow ? preview(focusRow.slot, focusRow.id) : null;
  const filled = Object.keys(equipped).length;
  const sheet = sheetFor(equipped);
  const afterSheet = focusRow && focusPreview && equipped[focusRow.slot] !== focusRow.id
    ? sheetFor(equipWith(equipped, focusRow.slot, focusRow.id, focusPreview.conflicts)) : null;

  const setLevel = (key: 'minLevel' | 'maxLevel', raw: string) => {
    const value = raw.trim() === '' ? null : Math.max(0, Math.min(999, Math.trunc(Number(raw))));
    setFilters(old => ({ ...old, [key]: Number.isFinite(value) ? value : null }));
  };
  const toggleQuality = (id: number) => setFilters(old => ({
    ...old, qualities: old.qualities.includes(id) ? old.qualities.filter(q => q !== id) : [...old.qualities, id],
  }));

  return (
    <div className="forge" aria-busy={busy}>
      <section className="forge-panel forge-slots" aria-label="Ranuras del equipamiento">
        <header className="forge-head"><h2>Equipamiento</h2><span className="forge-count">{filled}/15</span></header>
        <div className="slot-grid">
          {slotOrder.map(id => {
            const itemId = equipped[id];
            const pinned = !itemId ? pins[id] : undefined;
            const shown = itemId ?? pinned;
            return (
              <button type="button" key={id} className="slot-cell" aria-pressed={slot === id}
                data-filled={Boolean(itemId)} style={qualityStyle(shown ? qualityOf(shown) : undefined)}
                title={`${slotNames[id]} · ${itemId ? name(itemId) : pinned ? `Fijada: ${name(pinned)}` : 'Vacío'}`}
                aria-label={`${slotNames[id]}: ${itemId ? name(itemId) : 'vacío'}`}
                onClick={() => onSlot(id)}>
                <EquipmentIcon itemId={shown} slot={id} graphic={graphics.get(shown ?? 0)} />
                <small>{slotNames[id]}</small>
              </button>
            );
          })}
        </div>
        <button type="button" className="slot-all" aria-pressed={slot === 0} onClick={() => onSlot(0)}>Todas las ranuras</button>
        {busy && <div className="forge-loading" role="status"><RunningJalato /><span>Calculando…</span></div>}
      </section>

      <section className="forge-panel forge-list" aria-label={view === 'characteristics' ? 'Características del personaje' : view === 'enchantments' ? 'Engarces y sublimaciones' : 'Piezas para la ranura'}>
        <header className="forge-head">
          {onView ? (
            <div className="forge-tabs" role="tablist" aria-label="Vistas del constructor">
              <button type="button" role="tab" aria-selected={view === 'gear'} className="forge-tab" onClick={() => onView('gear')}>
                {slot && view === 'gear' ? slotNames[slot] : 'Equipo'}
              </button>
              {characteristicsView && (
                <button type="button" role="tab" aria-selected={view === 'characteristics'} className="forge-tab" onClick={() => onView('characteristics')}>
                  Características{characteristicsBadge ? <small>{characteristicsBadge}</small> : null}
                </button>
              )}
              {enchantmentsView && (
                <button type="button" role="tab" aria-selected={view === 'enchantments'} className="forge-tab" onClick={() => onView('enchantments')}>
                  Engarces{enchantmentsBadge ? <small>{enchantmentsBadge}</small> : null}
                </button>
              )}
            </div>
          ) : (
            <h2>{slot ? slotNames[slot] : 'Todas las ranuras'}</h2>
          )}
          {view === 'gear' && <span className="forge-count">{fmt(filtered.length)}</span>}
        </header>
        {view === 'characteristics' && characteristicsView ? characteristicsView
          : view === 'enchantments' && enchantmentsView ? enchantmentsView
          : <>
        <div className="forge-search">
          <label className="search">
            <Search size={15} />
            <input type="search" aria-label="Buscar equipo por nombre o ID" placeholder="Nombre o ID"
              value={search} onChange={event => onSearch(event.target.value)} />
          </label>
          <button type="button" className="filter-toggle" aria-expanded={showFilters} aria-controls="forge-filters"
            onClick={() => setShowFilters(open => !open)}>
            <SlidersHorizontal size={15} /> Filtros{activeFilters > 0 && <b>{activeFilters}</b>}
          </button>
        </div>
        {showFilters && (
          <div className="forge-filters" id="forge-filters">
            <div className="filter-row">
              <label>Nivel <input type="number" inputMode="numeric" min={0} max={999} placeholder="mín."
                aria-label="Nivel mínimo" value={filters.minLevel ?? ''} onChange={event => setLevel('minLevel', event.target.value)} /></label>
              <span aria-hidden="true">–</span>
              <input type="number" inputMode="numeric" min={0} max={999} placeholder="máx." aria-label="Nivel máximo"
                value={filters.maxLevel ?? ''} onChange={event => setLevel('maxLevel', event.target.value)} />
              <button type="button" className="chip" onClick={() => setFilters(old => ({ ...old, minLevel: Math.max(0, level - 15), maxLevel: level }))}>
                Mi franja
              </button>
              <select aria-label="Aporta la estadística" value={filters.stat}
                onChange={event => setFilters(old => ({ ...old, stat: event.target.value as EquipmentFilters['stat'] }))}>
                <option value="any">Cualquier estadística</option>
                <option value="ap">Da PA</option>
                <option value="mp">Da PM</option>
                <option value="critical">Da crítico</option>
                <option value="resistance">Da resistencia</option>
              </select>
            </div>
            <div className="filter-row" role="group" aria-label="Rareza">
              {qualities.filter(q => q.id > 0).map(q => (
                <button type="button" key={q.id} className="chip rarity-chip" aria-pressed={filters.qualities.includes(q.id)}
                  style={qualityStyle(q.id)} onClick={() => toggleQuality(q.id)}>{q.label}</button>
              ))}
              {activeFilters > 0 && (
                <button type="button" className="chip clear" onClick={() => setFilters(noEquipmentFilters)}><X size={13} /> Limpiar</button>
              )}
            </div>
          </div>
        )}
        <ul className="forge-items" onPointerLeave={() => setHovered(null)}>
          {filtered.slice(0, 80).map((row, index) => {
            const before = equipped[row.slot] !== undefined && equipped[row.slot] !== row.id ? pieceStats(equipped[row.slot], row.slot) : undefined;
            const isEquipped = equipped[row.slot] === row.id;
            const isInspected = inspected?.id === row.id && inspected.slot === row.slot;
            return (
              <li key={`${row.id}-${row.slot}-${index}`} className="forge-item" style={qualityStyle(row.quality)}
                data-inspected={isInspected} data-over={row.level > level}
                onPointerEnter={() => setHovered({ id: row.id, slot: row.slot })}>
                <button type="button" className="forge-item-main" aria-pressed={isInspected}
                  aria-label={`Ver ficha de ${row.name}`}
                  onClick={() => setInspected(isInspected ? null : { id: row.id, slot: row.slot })}
                  onFocus={() => setHovered({ id: row.id, slot: row.slot })} onBlur={() => setHovered(null)}>
                  <span className="item-frame"><EquipmentIcon itemId={row.id} slot={row.slot} graphic={graphics.get(row.id)} /></span>
                  <span className="forge-item-text">
                    <strong>{row.name}</strong>
                    <small>Nv. {row.level}{!slot && ` · ${slotNames[row.slot]}`}{row.quality !== undefined && ` · ${qualities[row.quality]?.label}`}</small>
                  </span>
                  <span className="forge-deltas">
                    {before && listGems.every(gem => statValue(row.stats, gem.key) === statValue(before, gem.key))
                      && <span className="delta">= igual</span>}
                    {listGems.map(gem => {
                      const value = statValue(row.stats, gem.key);
                      const delta = before ? value - statValue(before, gem.key) : value;
                      if (!delta) return null;
                      return <span key={gem.key} className="delta" data-sign={Math.sign(delta)} data-stat={gem.key}>
                        {signed(delta, gem.unit)} {gem.short}
                      </span>;
                    })}
                  </span>
                </button>
                <button type="button" className="equip-button" disabled={!ready || busy} aria-pressed={isEquipped}
                  aria-label={isEquipped ? `Desequipar ${row.name} de ${slotNames[row.slot]}` : `Equipar ${row.name} en ${slotNames[row.slot]}`}
                  title={isEquipped ? 'Desequipar' : 'Equipar'}
                  // Like in Wakfu: whatever can't stay with the new piece comes off (the builder says what).
                  onClick={() => isEquipped ? onUnequip(row.slot) : onEquip(row.slot, row.id)}>
                  {isEquipped ? <><Check size={14} /> Desequipar</> : 'Equipar'}
                </button>
              </li>
            );
          })}
          {!filtered.length && <li className="forge-empty">No hay piezas con estos filtros.</li>}
          {filtered.length > 80 && <li className="forge-empty">Se muestran 80 de {fmt(filtered.length)}. Afina con los filtros.</li>}
        </ul>
        </>}
      </section>

      <section className="forge-panel forge-sheet" aria-label="Estadísticas del conjunto" aria-live="polite">
        <header className="forge-head"><h2>{focusRow ? 'Vista previa' : 'Conjunto'}</h2></header>
        <CharacterSheetView sheet={sheet} after={afterSheet} />
        {focusRow && focusPreview && (
          <div className="sheet-item" style={qualityStyle(focusRow.quality)}>
            <div className="sheet-item-title">
              <span className="item-frame"><EquipmentIcon itemId={focusRow.id} slot={focusRow.slot} graphic={graphics.get(focusRow.id)} /></span>
              <div><strong>{focusRow.name}</strong>
                <small>{slotNames[focusRow.slot]} · Nv. {focusRow.level}{focusRow.quality !== undefined && ` · ${qualities[focusRow.quality]?.label}`}</small></div>
            </div>
            <CharacteristicList value={characteristicsOf(focusRow.id)} />
            <p className="sheet-replace">
              {focusPreview.replaced ? <>Sustituye a <b>{name(focusPreview.replaced)}</b></> : equipped[focusRow.slot] === focusRow.id ? 'Equipada ahora' : 'Ranura vacía'}
            </p>
            {focusPreview.conflicts.length > 0 && (
              <p className="sheet-warning" role="note"><AlertTriangle size={14} /> Al equiparla se quita {focusPreview.conflicts
                .map(c => `${name(c.item_id)} (${slotNames[c.slot]})`).join(', ')}: en Wakfu no pueden ir juntas.</p>
            )}
            {focusPreview.reason === 'level' && <p className="sheet-warning" role="note"><AlertTriangle size={14} /> Supera el nivel {level} del conjunto.</p>}
            {focusPreview.reason === 'unverified' && <p className="sheet-note">El total con esta pieza queda pendiente: revisa sus datos en el catálogo.</p>}
            {inspected && inspected.id === focusRow.id && inspected.slot === focusRow.slot && (
              <div className="sheet-actions">
                {equipped[focusRow.slot] === focusRow.id
                  ? <>
                    <button type="button" className="button secondary compact" disabled={!ready || busy} onClick={() => onUnequip(focusRow.slot)}>Desequipar</button>
                    {onOpenEnchantments && <button type="button" className="button ghost compact" onClick={() => onOpenEnchantments(focusRow.slot)}>Engarces</button>}
                  </>
                  : <button type="button" className="button primary compact" disabled={!ready || busy}
                    onClick={() => onEquip(focusRow.slot, focusRow.id)}>{focusPreview.conflicts.length ? 'Equipar y quitar' : 'Equipar'}</button>}
                {itemTools(focusRow)}
              </div>
            )}
            {!inspected && <p className="sheet-note">Pulsa la pieza para fijarla o contar copias.</p>}
          </div>
        )}
        {!focusRow && <p className="sheet-note">Pasa el ratón por una pieza para compararla.</p>}
      </section>
    </div>
  );
}
