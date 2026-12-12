'use client';

import { AlertTriangle, BookOpen, Check, Gauge, Hammer, Lock, LockOpen, Search, Shirt, SlidersHorizontal, Sparkles, Users, X } from 'lucide-react';
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { EquipmentIcon, RunningJalato } from './armory';
import { slotNames, type Characteristics, type Stats } from './builder-data';
import { signedAmount, type CharacterSheet } from './character-sheet-logic';
import { isRareQuality, keyLosses, rarePieceCheck, summarizeSheet, type RareCheck } from './rare-piece-logic';
import {
  combinedMasterySum,
  comparePieceAgainstCurrent,
  inferBuildMasteries,
  pieceMasteryTotal,
  pieceOffensiveMastery, pieceResistanceTotal,
  SUM_MASTERY_OPTIONS,
  type PieceComparison,
  type SumMasteryKey,
} from './piece-compare-logic';
import { doubleShardsForSlot, isSocketableSlot, socketColorNames } from './enchantments-logic';
import { usePersistedState } from './persisted-state';
import { CharacterSheetView } from './character-sheet';
import {
  equipmentStatFilters, equipWith, equipmentTypeGroups, excludableMasteries, filterSetEquipment, fmt, sortByStat, noEquipmentFilters,
  type EquipPreview, type EquipmentFilters, type SetEquipmentRow,
} from './builder-logic';
import { ItemSource } from './item-source';
import { MarketBlock } from './market-offers';
import { seenWhen, type MarketInfo } from './market-scan-logic';
import { kamasText } from './set-forge-logic';
import { WakfuCharacteristicIcon, WakfuIcon, type WakfuStatIconKey } from './wakfu-icons';

/** Wakfu characteristic icon code for each equipment stat filter option. */
const statFilterIconCode: Record<EquipmentFilters['stat'], string> = {
  any: 'DMG_IN_PERCENT',
  ap: 'AP',
  mp: 'MP',
  wp: 'WP',
  range: 'RANGE',
  hp: 'HP',
  critical: 'FEROCITY',
  block: 'BLOCK',
  resistance: 'RES_IN_PERCENT',
  mastery_elemental: 'DMG_IN_PERCENT',
  mastery_melee: 'MELEE_DMG',
  mastery_distance: 'RANGED_DMG',
  mastery_critical: 'CRITICAL_BONUS',
  mastery_rear: 'BACKSTAB_BONUS',
  mastery_berserk: 'BERSERK_DMG',
  mastery_heal: 'HEAL_IN_PERCENT',
  dodge: 'DODGE',
  tackle: 'TACKLE',
  willpower: 'WILLPOWER',
};

function sortIconCode(sort: string): string {
  if (sort === 'mastery_total') return 'DMG_IN_PERCENT';
  if (sort === 'cheapest') return 'PROSPECTION';
  if (sort === 'level' || sort === 'highest') return 'WISDOM';
  if (sort.startsWith('stat:')) {
    const key = sort.slice(5) as EquipmentFilters['stat'];
    return statFilterIconCode[key] ?? 'FINAL_DMG_IN_PERCENT';
  }
  return 'FINAL_DMG_IN_PERCENT';
}

const QUICK_STAT_CHIPS: [EquipmentFilters['stat'], string, string][] = [
  ['ap', 'PA', 'AP'],
  ['mp', 'PM', 'MP'],
  ['range', 'Alcance', 'RANGE'],
  ['critical', 'Crítico', 'FEROCITY'],
  ['resistance', 'Resistencia', 'RES_IN_PERCENT'],
];

/** Shows which shards receive double value (×2) on `slot`, colored by socket (Red/Green/Blue). */
function SlotDoubleShards({ slot }: { slot: number }) {
  const doubles = doubleShardsForSlot(slot);
  if (!doubles.length) return null;
  return (
    <div className="slot-x2-box" role="note" aria-label={`Engarces dobles en ${slotNames[slot]}`}>
      <span className="slot-x2-head">
        <b>×2</b> Engarces dobles en {slotNames[slot]}
      </span>
      <div className="slot-x2-list">
        {doubles.map(shard => (
          <span
            key={shard.id}
            className="slot-x2-chip"
            data-color={shard.color}
            title={`Ranura ${socketColorNames[shard.color]}: ${shard.label} da el doble en ${slotNames[slot]}`}
          >
            <span className="slot-x2-dot" aria-hidden="true" />
            <WakfuCharacteristicIcon code={shard.icon} size={13} />
            <span>{shard.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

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

export const qualityStyle = (quality?: number) => (quality === undefined ? undefined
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

const verdictText: Record<RareCheck['verdict'], string> = {
  worse: 'No te compensa: la otra da lo mismo o más.',
  trade: 'Decide si te compensa el cambio.',
  better: 'Te compensa: no pierdes nada.',
};

function PieceVerdict({ comp, replacedName }: { comp: PieceComparison; replacedName?: string }) {
  const rows: [keyof PieceComparison['diff'], string, string, string?][] = [
    ['mastery', comp.masteryLabel, 'DMG_IN_PERCENT'],
    ['ap', 'PA', 'AP'],
    ['mp', 'PM', 'MP'],
    ['range', 'alcance', 'RANGE'],
    ['wp', 'PW', 'WP'],
    ['critical', '% crítico', 'FEROCITY', '%'],
    ['minResPct', 'res. mín.', 'RES_IN_PERCENT', '%'],
    ['ehp', 'EHP', 'HP'],
  ];
  const parts = rows
    .filter(([key]) => comp.diff[key] !== 0)
    .map(([key, label, icon, unit]) => ({
      key,
      icon,
      text: `${signedAmount(comp.diff[key], fmt)}${unit ?? ''} ${label}`,
      sign: Math.sign(comp.diff[key]),
    }));
  return (
    <div className="rare-verdict piece-verdict" data-verdict={comp.verdict} role="note">
      <p>
        <strong>{comp.headline}</strong>
        {replacedName ? <> frente a <b>{replacedName}</b></> : ' para esta ranura'}
      </p>
      {parts.length > 0 && (
        <p className="rare-diff">
          {parts.map(part => (
            <span key={part.key} className="delta" data-sign={part.sign}>
              <WakfuCharacteristicIcon code={part.icon} size={13} /> {part.text}
            </span>
          ))}
        </p>
      )}
      <p className="rare-say">{comp.reason}</p>
    </div>
  );
}

/** Relic or epic against the best ordinary piece of its slot (only one of each per build). */
function RareVerdict({ check, quality, name, slot }: { check: RareCheck; quality?: number; name: (id: number) => string; slot: number }) {
  const rows: [keyof RareCheck['diff'], string, string][] = [
    ['ap', 'PA', 'AP'], ['mp', 'PM', 'MP'], ['range', 'alcance', 'RANGE'], ['wp', 'PW', 'WP'],
    ['mastery', 'dominio', 'DMG_IN_PERCENT'], ['resistance', 'resistencia', 'RES_IN_PERCENT'],
    ['critical', '% crítico', 'FEROCITY'], ['hp', 'PdV', 'HP'],
  ];
  const parts = rows.filter(([key]) => check.diff[key]).map(([key, label, icon]) => ({ key, icon, text: `${signedAmount(check.diff[key], fmt)} ${label}`, sign: Math.sign(check.diff[key]) }));
  return (
    <div className="rare-verdict" data-verdict={check.verdict} role="note">
      <p><strong>¿Vale la pena {quality === 7 ? 'este épico' : 'esta reliquia'}?</strong> Solo puedes llevar {quality === 7 ? 'un épico' : 'una reliquia'}.
        Frente a <b>{name(check.alternative)}</b>, la mejor {slot === 10 ? 'coraza' : 'pieza'} normal de tu nivel:</p>
      <p className="rare-diff">{parts.length ? parts.map(part => <span key={part.key} className="delta" data-sign={part.sign}><WakfuCharacteristicIcon code={part.icon} size={13} /> {part.text}</span>) : 'Lo mismo.'}</p>
      <p className="rare-say">{verdictText[check.verdict]}{slot === 10 ? ' Las corazas dan PA o PM; casi solo las reliquias y los épicos dan los dos.' : ''}</p>
    </div>
  );
}

export function PieceHoverCard({
  item, slot, graphic, price, owned, rect,
}: {
  item: { item_id: number; name: string; level: number; quality?: number; gfx_id?: number; characteristics?: Characteristics; passives?: string[] };
  slot: number;
  graphic?: number;
  price?: number | null;
  owned?: number;
  rect: { left: number; right: number; top: number; bottom: number };
}) {
  const width = 290;
  const vw = typeof window === 'undefined' ? 1280 : window.innerWidth;
  const vh = typeof window === 'undefined' ? 800 : window.innerHeight;
  const left = rect.right + 10 + width <= vw ? rect.right + 10 : Math.max(8, rect.left - width - 10);
  const top = Math.max(8, Math.min(rect.top, vh - 340));
  return (
    <aside className="piece-hover-card" role="tooltip" style={{ ...qualityStyle(item.quality), left, top }}>
      <header>
        <span className="item-frame"><EquipmentIcon itemId={item.item_id} slot={slot} graphic={graphic ?? item.gfx_id} /></span>
        <div>
          <strong>{item.name}</strong>
          <small>Nv. {item.level} · {slotNames[slot]}{item.quality !== undefined ? ` · ${qualities[item.quality]?.label}` : ''}</small>
        </div>
      </header>
      <CharacteristicList value={item.characteristics} />
      <SlotDoubleShards slot={slot} />
      {item.passives && item.passives.length > 0 && <small className="piece-hover-note">{item.passives.join(' · ')}</small>}
      {(price || (owned ?? 0) > 0) && (
        <footer className="piece-hover-foot">
          {price ? <span>Mercado: <b>{kamasText(price)}</b></span> : null}
          {(owned ?? 0) > 0 ? <span>Tienes <b>×{fmt(owned!)}</b></span> : null}
        </footer>
      )}
    </aside>
  );
}

export function CharacteristicList({ value }: { value?: Characteristics }) {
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
  const masterySum = pieceMasteryTotal(value);
  return (
    <dl className="sheet-characteristics">
      {rows.map(row => (
        <div key={row.key}>
          <dt><WakfuCharacteristicIcon code={row.icon} size={14} /><span>{row.label}</span></dt>
          <dd>{row.amount}</dd>
        </div>
      ))}
      {masterySum && (
        <div className="sheet-mastery-total" title={masterySum.parts.join(' + ')}>
          <dt><WakfuCharacteristicIcon code="DMG_IN_PERCENT" size={14} /><span>Dominio total</span></dt>
          <dd>+{fmt(masterySum.total)} <small>({masterySum.parts.join(' + ')})</small></dd>
        </div>
      )}
    </dl>
  );
}

// Flat resistance of the weakest element misleads next to the sheet's per-element view.
const listGems = gems.filter(gem => gem.key !== 'resistance');
const statValue = (stats: Stats, key: StatKey) => key === 'resistance' ? Math.min(...stats.resistance) : stats[key];
const signed = (value: number, unit = '') => `${value > 0 ? '+' : ''}${fmt(value)}${unit}`;

const forgeViews = [
  { id: 'gear', label: 'Equipo', icon: Shirt },
  { id: 'optimizer', label: 'Armador', icon: Hammer },
  { id: 'characteristics', label: 'Características', icon: Gauge },
  { id: 'spells', label: 'Hechizos', icon: BookOpen },
  { id: 'enchantments', label: 'Encantamientos', icon: Sparkles },
  { id: 'summary', label: 'Resumen', icon: SlidersHorizontal },
  { id: 'community', label: 'Comunidad', icon: Users },
] as const;
export type ForgeView = typeof forgeViews[number]['id'];

export function EquipmentForge({
  buildId, rows, slot, onSlot, search, onSearch, equipped, level, pins, ready, busy,
  name, graphics, qualityOf, characteristicsOf, pieceStats, sheetFor, preview, onEquip, onUnequip, itemTools,
  view, onView, characteristicsView, characteristicsBadge, enchantmentsView, enchantmentsBadge, onOpenEnchantments,
  optimizerView, spellsView, summaryView, communityView, onPin, inventory, equipmentTypes, onCraft, originContext, slotRows, wornExtras, marketOf, blockedBy, wantedSockets, wantsSublimation, manualPrices, manualPriceDates, onSetPrice,
}: {
  /** Market price and offers of a piece (scan, later also the community). */
  marketOf?: (id: number) => MarketInfo | undefined;
  /** Slots blocked by another equipped piece (e.g. slot 2 blocked by a 2-hand weapon in slot 1). */
  blockedBy?: Record<number, number>;
  /** Hand-entered prices saved in the workspace. */
  manualPrices?: Record<number, number>;
  /** Epoch ms timestamps for hand-entered prices. */
  manualPriceDates?: Record<number, number>;
  /** Persist a manual price for any piece across Equipo, Armador, Catálogo and Oficios. */
  onSetPrice?: (itemId: number, kamas: number | null) => void;
  /** Socket colours of the piece worn in a slot, to rank offers by the sockets you need. */
  wantedSockets?: (slot: number) => number[];
  /** The build plans a sublimation on this slot. */
  wantsSublimation?: (slot: number) => boolean;
  /** Shown under a worn piece's stats: the elements of its «de N elementos» stats. */
  wornExtras?: (slot: number, id: number) => ReactNode;
  /** Every piece of a slot (no search), to check whether a relic or epic is worth it. */
  slotRows?: (slot: number) => SetEquipmentRow[];
  /** What the player has, to say where each piece comes from. */
  originContext?: import('./item-origin').OriginContext;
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
  view: ForgeView;
  onView: (next: ForgeView) => void;
  characteristicsView?: ReactNode;
  characteristicsBadge?: string;
  enchantmentsView?: ReactNode;
  enchantmentsBadge?: string;
  onOpenEnchantments?: (slot: number) => void;
  optimizerView: ReactNode;
  spellsView: ReactNode;
  summaryView: ReactNode;
  communityView: ReactNode;
  onPin: (slot: number, item: number) => void;
  inventory: Record<number, number>;
  equipmentTypes?: Record<number, string>;
  /** Sends one piece to Oficios to plan its craft. */
  onCraft?: (itemId: number) => void;
  /** Open build: what to look for (stats, masteries, order) is kept per build. */
  buildId?: string;
}) {
  const [filters, setFilters] = usePersistedState<EquipmentFilters>('eq.filters', noEquipmentFilters, undefined, buildId);
  const [showFilters, setShowFilters] = usePersistedState('eq.showFilters', false);
  const [ownedOnly, setOwnedOnly] = usePersistedState('eq.ownedOnly', false);
  const [marketOnly, setMarketOnly] = usePersistedState('eq.marketOnly', false);
  const [maxKamas, setMaxKamas] = usePersistedState<number | null>('eq.maxKamas', null);
  const [hideDuplicateRare, setHideDuplicateRare] = usePersistedState('eq.hideDuplicateRare', false);
  const [sort, setSort] = usePersistedState<string>('eq.sort', 'level', undefined, buildId);
  const [sumMasteries, setSumMasteries] = usePersistedState<SumMasteryKey[]>('eq.sumMasteries', [], undefined, buildId);
  const [limits, setLimits] = useState({ rows, count: 40 });
  const [inspected, setInspected] = useState<{ id: number; slot: number } | null>(null);
  const [hovered, setHovered] = useState<{ id: number; slot: number } | null>(null);
  const [priceDrafts, setPriceDrafts] = useState<Record<number, string>>({});
  const wornRareSlots = useMemo(() => {
    let relicSlot: number | null = null;
    let epicSlot: number | null = null;
    for (const [s, itemId] of Object.entries(equipped)) {
      const q = qualityOf(itemId);
      if (q === 5) relicSlot = Number(s);
      if (q === 7) epicSlot = Number(s);
    }
    return { relicSlot, epicSlot };
  }, [equipped, qualityOf]);
  const filtered = useMemo(() => {
    let source = ownedOnly ? rows.filter(row => (inventory[row.id] ?? 0) > 0) : rows;
    if (marketOf && (marketOnly || maxKamas !== null)) {
      source = source.filter(row => {
        const m = marketOf(row.id);
        if (!m) return false;
        if (maxKamas !== null && m.kamas > maxKamas) return false;
        return true;
      });
    }
    if (hideDuplicateRare && (wornRareSlots.relicSlot !== null || wornRareSlots.epicSlot !== null)) {
      source = source.filter(row => {
        if (row.quality === 5 && wornRareSlots.relicSlot !== null && wornRareSlots.relicSlot !== row.slot) return false;
        if (row.quality === 7 && wornRareSlots.epicSlot !== null && wornRareSlots.epicSlot !== row.slot) return false;
        return true;
      });
    }
    const next = filterSetEquipment(source, filters);
    if (sumMasteries.length > 0) {
      next.sort((a, b) =>
        combinedMasterySum(characteristicsOf(b.id), sumMasteries) - combinedMasterySum(characteristicsOf(a.id), sumMasteries)
        || b.level - a.level,
      );
      return next;
    }
    if (sort === 'mastery_total') {
      next.sort((a, b) => pieceOffensiveMastery(characteristicsOf(b.id)) - pieceOffensiveMastery(characteristicsOf(a.id)) || b.level - a.level);
      return next;
    }
    if (sort === 'name') next.sort((a, b) => a.name.localeCompare(b.name, 'es') || b.level - a.level);
    if (sort === 'highest') next.sort((a, b) => b.level - a.level);
    if (sort.startsWith('stat:')) return sortByStat(next, sort.slice(5) as EquipmentFilters['stat']);
    // Cheapest known first; pieces with no market price go last, by level.
    if (sort === 'cheapest') next.sort((a, b) => (marketOf?.(a.id)?.kamas ?? Infinity) - (marketOf?.(b.id)?.kamas ?? Infinity) || b.level - a.level);
    return next;
  }, [rows, filters, inventory, sort, ownedOnly, marketOnly, maxKamas, hideDuplicateRare, wornRareSlots, marketOf, sumMasteries, characteristicsOf]);
  const limit = limits.rows === rows ? limits.count : 40;
  const activeFilters = Number(filters.minLevel !== null) + Number(filters.maxLevel !== null)
    + Number(filters.qualities.length > 0) + Number(filters.stat !== 'any') + Number(ownedOnly)
    + Number(marketOnly) + Number(maxKamas !== null) + Number(hideDuplicateRare)
    + Number(filters.typeIds !== undefined) + Number(Boolean(filters.exclude?.length)) + Number(sort !== 'level') + Number(sumMasteries.length > 0);
  const typeOptions = useMemo(() => equipmentTypeGroups(equipmentTypes ?? {}, new Set(rows.flatMap(row => row.equipmentTypeId === undefined ? [] : [row.equipmentTypeId]))), [equipmentTypes, rows]);
  const [typeKey, setTypeKey] = usePersistedState('eq.typeKey', '', undefined, buildId);
  const find = (target: { id: number; slot: number } | null) => target
    ? rows.find(row => row.id === target.id && row.slot === target.slot) : undefined;
  // Keep the inspected piece open while moving the pointer to its actions.
  const inspectedRow = find(inspected);
  const focusRow = view === 'gear' ? (find(hovered) ?? inspectedRow) : undefined;
  const focusPreview = focusRow ? preview(focusRow.slot, focusRow.id) : null;
  const filled = Object.keys(equipped).length
    + Object.keys(blockedBy ?? {}).filter(s => equipped[Number(s)] === undefined).length;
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

  const equippedRow = slot && equipped[slot] !== undefined ? find({ id: equipped[slot], slot }) : undefined;
  const shownRow = (view === 'gear' ? find(hovered) : undefined) ?? inspectedRow ?? equippedRow;
  const detailPreview = view === 'gear' && shownRow ? preview(shownRow.slot, shownRow.id) : null;
  // What equipping the shown piece takes away, and whether a relic/epic beats the best ordinary piece.
  const advice = useMemo(() => {
    if (!shownRow || view !== 'gear') return null;
    const previewOf = preview(shownRow.slot, shownRow.id);
    const nextSheet = equipped[shownRow.slot] === shownRow.id
      ? null
      : sheetFor(equipWith(equipped, shownRow.slot, shownRow.id, previewOf.conflicts));
    const withPiece = (id: number) => summarizeSheet(sheetFor(equipWith(equipped, shownRow.slot, id, preview(shownRow.slot, id).conflicts)));
    const losses = nextSheet ? keyLosses(summarizeSheet(sheet), summarizeSheet(nextSheet)) : [];
    const wornId = equipped[shownRow.slot];
    const comparison = nextSheet
      ? comparePieceAgainstCurrent(
          sheet,
          nextSheet,
          characteristicsOf(shownRow.id),
          wornId !== undefined ? characteristicsOf(wornId) : undefined,
          sumMasteries,
        )
      : null;
    // Only relics and epics need the whole slot compared.
    const rare = slotRows && isRareQuality(shownRow.quality)
      ? rarePieceCheck(shownRow, slotRows(shownRow.slot), level, withPiece) : null;
    return { losses, rare, comparison };
  }, [shownRow, view, equipped, sheet, level, slotRows, sheetFor, preview, characteristicsOf, sumMasteries]);
  const emptyDetail = view === 'gear' && !shownRow && (
    <aside className="sheet-item workbench-inspector inspector-empty" aria-label="Detalle de la pieza">
      <p><strong>{slot ? slotNames[slot] : 'Ficha de la pieza'}</strong></p>
      {slot && blockedBy?.[slot] !== undefined ? (
        <p className="sheet-note">
          Ocupada por <b>{name(blockedBy[slot])}</b> (arma a 2 manos). Si equipas un escudo o una daga aquí, se retirará el arma a 2 manos.
        </p>
      ) : (
        <p className="sheet-note">{slot ? 'Ranura vacía. ' : ''}Pulsa una pieza de la lista para ver todas sus estadísticas, compararla y equiparla.</p>
      )}
    </aside>
  );
  const itemDetail = shownRow && detailPreview && (
          <aside className="sheet-item workbench-inspector" aria-label="Detalle de la pieza" style={qualityStyle(shownRow.quality)}>
            {inspectedRow && <button type="button" className="icon-button inspector-close" aria-label="Cerrar ficha" onClick={() => { setInspected(null); setHovered(null); }}><X size={15} /></button>}
            <div className="sheet-item-title">
              <span className="item-frame"><EquipmentIcon itemId={shownRow.id} slot={shownRow.slot} graphic={graphics.get(shownRow.id)} /></span>
              <div><strong>{shownRow.name}</strong>
                <small>{slotNames[shownRow.slot]} · Nv. {shownRow.level}{shownRow.quality !== undefined && ` · ${qualities[shownRow.quality]?.label}`}</small></div>
            </div>
            <CharacteristicList value={characteristicsOf(shownRow.id)} />
            <SlotDoubleShards slot={shownRow.slot} />
            {equipped[shownRow.slot] === shownRow.id && wornExtras?.(shownRow.slot, shownRow.id)}
            {marketOf && <MarketBlock info={marketOf(shownRow.id)} wanted={wantedSockets?.(shownRow.slot) ?? []} wantsSublimation={wantsSublimation?.(shownRow.slot)} />}
            {onSetPrice && (() => {
              const saved = manualPrices?.[shownRow.id];
              const value = priceDrafts[shownRow.id] ?? (saved ? String(saved) : '');
              const commit = (rawText: string) => {
                const trimmed = rawText.trim();
                const parsed = trimmed ? Number(trimmed) : null;
                const kamas = parsed !== null && Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
                if (kamas !== (saved ?? null)) onSetPrice(shownRow.id, kamas);
                setPriceDrafts(prev => {
                  const next = { ...prev };
                  delete next[shownRow.id];
                  return next;
                });
              };
              const savedAt = manualPriceDates?.[shownRow.id];
              return (
                <label className="sheet-price-edit">
                  <span>Precio manual (K){savedAt ? <small> · {seenWhen(savedAt)}</small> : null}</span>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    placeholder="Escribir precio…"
                    aria-label={`Precio manual en kamas para ${shownRow.name}`}
                    value={value}
                    onChange={e => setPriceDrafts(prev => ({ ...prev, [shownRow.id]: e.target.value }))}
                    onBlur={e => commit(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commit(e.currentTarget.value);
                      }
                    }}
                  />
                </label>
              );
            })()}
            <p className="sheet-replace">
              {detailPreview.replaced ? <>Sustituye a <b>{name(detailPreview.replaced)}</b></> : equipped[shownRow.slot] === shownRow.id ? 'Equipada ahora' : 'Ranura vacía'}
            </p>
            {detailPreview.conflicts.length > 0 && (
              <p className="sheet-warning" role="note"><AlertTriangle size={14} /> Al equiparla se quita {detailPreview.conflicts
                .map(c => `${name(c.item_id)} (${slotNames[c.slot]})`).join(', ')}: en Wakfu no pueden ir juntas.</p>
            )}
            {advice && advice.losses.length > 0 && <p className="sheet-warning" role="note"><AlertTriangle size={14} /> Con esta pieza pierdes {advice.losses.join(' y ')}.</p>}
            {advice?.comparison && <PieceVerdict comp={advice.comparison} replacedName={detailPreview.replaced ? name(detailPreview.replaced) : undefined} />}
            {advice?.rare && <RareVerdict check={advice.rare} quality={shownRow.quality} name={name} slot={shownRow.slot} />}
            {detailPreview.reason === 'level' && <p className="sheet-warning" role="note"><AlertTriangle size={14} /> Supera el nivel {level} del conjunto.</p>}
            {detailPreview.reason === 'unverified' && <p className="sheet-note">El total con esta pieza queda pendiente: revisa sus datos en el catálogo.</p>}
              <div className="sheet-actions">
                {equipped[shownRow.slot] === shownRow.id
                  ? <>
                    <button type="button" className="button secondary compact" disabled={!ready || busy} onClick={() => onUnequip(shownRow.slot)}>Desequipar</button>
                    {onOpenEnchantments && isSocketableSlot(shownRow.slot) && <button type="button" className="button ghost compact" onClick={() => onOpenEnchantments(shownRow.slot)}>Engarces</button>}
                  </>
                  : <button type="button" className="button primary compact" disabled={!ready || busy}
                    onClick={() => onEquip(shownRow.slot, shownRow.id)}>{detailPreview.conflicts.length ? 'Equipar y quitar' : 'Equipar'}</button>}
                {itemTools(shownRow)}
              </div>
            <ItemSource itemId={shownRow.id} owned={inventory[shownRow.id] ?? 0} onCraft={onCraft} itemName={name(shownRow.id)} origin={originContext} />
          </aside>
        );

  return (
    <div className="forge workbench" aria-busy={busy}>
      <section className="forge-panel forge-slots" aria-label="Ranuras del equipamiento">
        <header className="forge-head"><h2>Equipamiento</h2><button type="button" className="slot-all" aria-pressed={slot === 0}
          onClick={() => { setInspected(null); setFilters(old => ({ ...old, typeIds: undefined })); setTypeKey(''); onSlot(0); onView('gear'); }}>Ver todas</button><span className="forge-count">{filled}/15</span></header>
        <div className="slot-grid">
          {slotOrder.map(id => {
            const itemId = equipped[id];
            const pinned = pins[id];
            const blocker = !itemId ? blockedBy?.[id] : undefined;
            const shown = itemId ?? pinned ?? blocker;
            return (
              <div key={id} className="workbench-slot">
              <button type="button" className="slot-cell" aria-pressed={slot === id}
                data-filled={Boolean(itemId)} data-blocked={Boolean(blocker)}
                style={qualityStyle(shown ? qualityOf(shown) : undefined)}
                title={`${slotNames[id]} · ${itemId ? name(itemId) : blocker ? `Ocupada por ${name(blocker)} (2 manos)` : pinned ? `Fijada: ${name(pinned)}` : 'Vacío'}`}
                aria-label={`${slotNames[id]}: ${itemId ? name(itemId) : blocker ? `ocupada por ${name(blocker)} (2 manos)` : pinned ? name(pinned) : 'vacío'}`}
                onClick={() => { setInspected(itemId || pinned ? { id: (itemId ?? pinned)!, slot: id } : null); setFilters(old => ({ ...old, typeIds: undefined })); setTypeKey(''); onSlot(id); }}>
                <EquipmentIcon itemId={shown} slot={blocker ? 1 : id} graphic={graphics.get(shown ?? 0)} />
                {blocker !== undefined && <span className="slot-2h-tag" aria-hidden="true">2M</span>}
                <small>{slotNames[id]}</small>
              </button>
              {(itemId || pinned) && <button type="button" className="workbench-pin" aria-pressed={Boolean(pinned)} disabled={!ready || busy}
                aria-label={pinned ? `Desfijar ${name(pinned)} en ${slotNames[id]}` : `Fijar ${name(itemId)} en ${slotNames[id]}`}
                title={pinned ? 'Desfijar para el armador' : 'Conservar al armar automáticamente'}
                onClick={() => onPin(id, pinned ?? itemId)}>{pinned ? <Lock size={12} /> : <LockOpen size={12} />}</button>}
              </div>
            );
          })}
        </div>
        {busy && <div className="forge-loading" role="status"><RunningJalato /><span>Calculando…</span></div>}
      </section>

      <nav className="forge-tabs workbench-tabs" role="tablist" aria-label="Vistas del constructor">
        {forgeViews.map(({ id, label, icon: Icon }, index) => (
          <button key={id} type="button" role="tab" id={`workbench-tab-${id}`} aria-controls="workbench-content" aria-selected={view === id}
            className="forge-tab" tabIndex={view === id ? 0 : -1} onClick={() => { setHovered(null); onView(id); }}
            onKeyDown={event => {
              const count = forgeViews.length;
              const next = event.key === 'ArrowRight' ? (index + 1) % count
                : event.key === 'ArrowLeft' ? (index + count - 1) % count
                  : event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : undefined;
              if (next === undefined) return;
              event.preventDefault();
              setHovered(null);
              onView(forgeViews[next].id);
              event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`#workbench-tab-${forgeViews[next].id}`)?.focus();
            }}>
            <Icon size={15} aria-hidden="true" /> {label}
            {id === 'characteristics' && characteristicsBadge && <small>{characteristicsBadge}</small>}
            {id === 'enchantments' && enchantmentsBadge && <small>{enchantmentsBadge}</small>}
          </button>
        ))}
      </nav>
      <div className="workbench-content" data-inspected={view === 'gear'} id="workbench-content" role="tabpanel" aria-labelledby={`workbench-tab-${view}`}>
        <div hidden={view !== 'optimizer'}>{optimizerView}</div>
        {view === 'summary' && summaryView}
        {view === 'community' && communityView}
        {view === 'spells' && spellsView}
        {(view === 'gear' || view === 'characteristics' || view === 'enchantments') && <section className="forge-panel forge-list" aria-label={view === 'characteristics' ? 'Características del personaje' : view === 'enchantments' ? 'Engarces y sublimaciones' : 'Piezas para la ranura'}>
        <header className="forge-head">
          <h2>{view === 'gear' ? slot ? slotNames[slot] : 'Catálogo de equipo' : view === 'characteristics' ? 'Características' : 'Engarces y sublimaciones'}</h2>
          {view === 'gear' && <span className="forge-count">{fmt(filtered.length)} resultados</span>}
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
          <div className="forge-filters wakfu-filters" id="forge-filters">
            <div className="wf-bar">
              <span className="wf-title">
                <WakfuIcon icon="fighter" size={15} />
                <strong>Filtros de equipo</strong>
                {activeFilters > 0 && <span className="wf-active-pill">{activeFilters}</span>}
              </span>
              <div className="wf-quick">
                <button
                  type="button"
                  className="chip icon-chip sum-chip wf-quick-btn"
                  aria-pressed={sort === 'mastery_total'}
                  title="Ordenar de mayor a menor por el dominio ofensivo total de cada pieza"
                  onClick={() => setSort(old => (old === 'mastery_total' ? 'level' : 'mastery_total'))}
                >
                  <WakfuCharacteristicIcon code="DMG_IN_PERCENT" size={14} />
                  Más dominio
                </button>
                <label className={`chip icon-chip wf-stock-chip${ownedOnly ? ' is-on' : ''}`}>
                  <input type="checkbox" checked={ownedOnly} onChange={event => setOwnedOnly(event.target.checked)} />
                  <WakfuIcon icon="loot" size={14} />
                  Solo mi stock
                </label>
                {marketOf && (
                  <button
                    type="button"
                    className="chip icon-chip wf-quick-btn"
                    aria-pressed={marketOnly}
                    title="Mostrar solo piezas con precio visto en mercado o escrito a mano"
                    onClick={() => setMarketOnly(on => !on)}
                  >
                    <WakfuCharacteristicIcon code="PROSPECTION" size={14} />
                    En mercado
                  </button>
                )}
                {(wornRareSlots.relicSlot !== null || wornRareSlots.epicSlot !== null) && (
                  <button
                    type="button"
                    className="chip icon-chip wf-quick-btn"
                    aria-pressed={hideDuplicateRare}
                    title={`Ocultar ${[
                      wornRareSlots.relicSlot !== null ? `Reliquias (ya llevas en ${slotNames[wornRareSlots.relicSlot]})` : null,
                      wornRareSlots.epicSlot !== null ? `Épicos (ya llevas en ${slotNames[wornRareSlots.epicSlot]})` : null,
                    ].filter(Boolean).join(' y ')}`}
                    onClick={() => setHideDuplicateRare(on => !on)}
                  >
                    Sin reliquia/épico repetido
                  </button>
                )}
                {activeFilters > 0 && (
                  <button
                    type="button"
                    className="chip clear wf-clear-btn"
                    onClick={() => {
                      setFilters(noEquipmentFilters);
                      setTypeKey('');
                      setOwnedOnly(false);
                      setMarketOnly(false);
                      setMaxKamas(null);
                      setHideDuplicateRare(false);
                      setSort('level');
                      setSumMasteries([]);
                    }}
                  >
                    <X size={13} /> Limpiar
                  </button>
                )}
              </div>
            </div>

            <div className="wf-grid">
              <div className="wf-field wf-field-level">
                <span className="wf-field-label">
                  <WakfuIcon icon="xp" size={14} /> Nivel
                </span>
                <div className="wf-level-inputs">
                  <input type="number" inputMode="numeric" min={0} max={999} placeholder="mín."
                    aria-label="Nivel mínimo" value={filters.minLevel ?? ''} onChange={event => setLevel('minLevel', event.target.value)} />
                  <span className="wf-dash" aria-hidden="true">–</span>
                  <input type="number" inputMode="numeric" min={0} max={999} placeholder="máx." aria-label="Nivel máximo"
                    value={filters.maxLevel ?? ''} onChange={event => setLevel('maxLevel', event.target.value)} />
                  <button type="button" className="chip wf-franja-btn" onClick={() => setFilters(old => ({ ...old, minLevel: Math.max(0, level - 15), maxLevel: level }))}>
                    Mi franja
                  </button>
                </div>
              </div>

              <div className="wf-field">
                <span className="wf-field-label">
                  <WakfuCharacteristicIcon code={statFilterIconCode[filters.stat]} size={14} /> Estadística
                </span>
                <select aria-label="Aporta la estadística" value={filters.stat}
                  onChange={event => setFilters(old => ({ ...old, stat: event.target.value as EquipmentFilters['stat'] }))}>
                  {equipmentStatFilters.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>

              {typeOptions.length > 1 && (
                <div className="wf-field">
                  <span className="wf-field-label">
                    <WakfuIcon icon="armor" size={14} /> Tipo
                  </span>
                  <select aria-label="Tipo de equipo" value={typeKey}
                    onChange={event => { const key = event.target.value; setTypeKey(key); setFilters(old => ({ ...old, typeIds: typeOptions.find(option => option.key === key)?.ids })); }}>
                    <option value="">Cualquier tipo</option>
                    {[...new Set(typeOptions.map(option => option.group))].map(group => group
                      ? <optgroup key={group} label={group}>
                        {typeOptions.filter(option => option.group === group).map(option => <option value={option.key} key={option.key}>{option.label}</option>)}
                      </optgroup>
                      : typeOptions.filter(option => !option.group).map(option => <option value={option.key} key={option.key}>{option.label}</option>))}
                  </select>
                </div>
              )}

              {marketOf && (
                <div className="wf-field">
                  <span className="wf-field-label">
                    <WakfuCharacteristicIcon code="PROSPECTION" size={14} /> Máx. kamas
                  </span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1000}
                    placeholder="Sin tope"
                    aria-label="Presupuesto máximo en kamas"
                    className="wf-kamas-input"
                    value={maxKamas ?? ''}
                    onChange={event => {
                      const raw = event.target.value.trim();
                      const n = raw === '' ? null : Math.max(1, Math.trunc(Number(raw)));
                      setMaxKamas(n !== null && Number.isFinite(n) ? n : null);
                    }}
                  />
                </div>
              )}

              <div className="wf-field">
                <span className="wf-field-label">
                  <WakfuCharacteristicIcon code={sortIconCode(sort)} size={14} /> Ordenar
                </span>
                <select aria-label="Ordenar resultados" value={sort} onChange={event => setSort(event.target.value)}>
                  <option value="level">Cerca de mi nivel</option>
                  <option value="highest">Mayor nivel</option>
                  <option value="name">Nombre</option>
                  {marketOf && <option value="cheapest">Más baratas (mercado)</option>}
                  <optgroup label="De mayor a menor">
                    <option value="mastery_total">Más dominio acumulado</option>
                    {equipmentStatFilters.filter(([value]) => value !== 'any').map(([value, label]) => <option key={value} value={`stat:${value}`}>Más {label.toLowerCase()}</option>)}
                  </optgroup>
                </select>
              </div>
            </div>

            <div className="wf-section" role="group" aria-label="Atajos de estadística">
              <div className="wf-section-head">
                <span className="wf-section-title">
                  <WakfuIcon icon="ap" size={14} />
                  Aporta clave
                </span>
                {filters.stat !== 'any' && (
                  <small className="wf-section-hint">Filtro activo</small>
                )}
              </div>
              <div className="wf-chips">
                {QUICK_STAT_CHIPS.map(([key, label, icon]) => {
                  const on = filters.stat === key;
                  return (
                    <button
                      type="button"
                      key={key}
                      className="chip icon-chip wf-stat-chip"
                      aria-pressed={on}
                      onClick={() => setFilters(old => ({ ...old, stat: on ? 'any' : key }))}
                    >
                      <WakfuCharacteristicIcon code={icon} size={14} />
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="wf-section" role="group" aria-label="Sumar dominios y ordenar de mayor a menor">
              <div className="wf-section-head">
                <span className="wf-section-title">
                  <WakfuCharacteristicIcon code="DMG_IN_PERCENT" size={14} />
                  Sumar y ordenar
                </span>
                <div className="wf-section-tools">
                  <small className="wf-section-hint">
                    {sumMasteries.length > 0 ? `${sumMasteries.length} en suma (mayor a menor)` : 'Combina varios dominios'}
                  </small>
                  <button
                    type="button"
                    className="chip wf-profile-btn"
                    title="Marcar automáticamente los dominios que está acumulando tu build actual"
                    onClick={() => setSumMasteries(inferBuildMasteries(sheet))}
                  >
                    Según mi build
                  </button>
                </div>
              </div>
              <div className="wf-chips">
                {SUM_MASTERY_OPTIONS.map(([key, label, icon]) => {
                  const on = sumMasteries.includes(key);
                  return (
                    <button
                      type="button"
                      key={key}
                      className="chip icon-chip sum-chip"
                      aria-pressed={on}
                      title={on ? `Quitar ${label.toLowerCase()} de la suma` : `Sumar dominio ${label.toLowerCase()} y ordenar de mayor a menor`}
                      onClick={() => setSumMasteries(old => (on ? old.filter(k => k !== key) : [...old, key]))}
                    >
                      <WakfuCharacteristicIcon code={icon} size={15} />
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="wf-section" role="group" aria-label="Excluir dominios">
              <div className="wf-section-head">
                <span className="wf-section-title">
                  <WakfuIcon icon="enemy" size={14} />
                  Sin dominio de
                </span>
                {(filters.exclude?.length ?? 0) > 0 && (
                  <small className="wf-section-hint wf-hint-warn">{filters.exclude?.length} excluidos</small>
                )}
              </div>
              <div className="wf-chips">
                {excludableMasteries.map(([key, label, icon]) => {
                  const on = filters.exclude?.includes(key) ?? false;
                  return (
                    <button type="button" key={key} className="chip icon-chip exclude-chip" aria-pressed={on}
                      title={on ? `Volver a mostrar piezas con dominio ${label.toLowerCase()}` : `Ocultar piezas que dan dominio ${label.toLowerCase()}`}
                      onClick={() => setFilters(old => ({ ...old, exclude: on ? old.exclude?.filter(k => k !== key) : [...old.exclude ?? [], key] }))}>
                      <WakfuCharacteristicIcon code={icon} size={15} />{label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="wf-section" role="group" aria-label="Rareza">
              <div className="wf-section-head">
                <span className="wf-section-title">
                  <WakfuIcon icon="loot" size={14} />
                  Rareza
                </span>
                {filters.qualities.length > 0 && (
                  <small className="wf-section-hint">{filters.qualities.length} seleccionadas</small>
                )}
              </div>
              <div className="wf-chips">
                {qualities.map(q => (
                  <button type="button" key={q.id} className="chip rarity-chip" aria-pressed={filters.qualities.includes(q.id)}
                    style={qualityStyle(q.id)} onClick={() => toggleQuality(q.id)}>{q.label}</button>
                ))}
              </div>
            </div>
          </div>
        )}
        <ul className="forge-items" onPointerLeave={() => setHovered(null)}>
          {filtered.slice(0, limit).map((row, index) => {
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
                    <small>Nv. {row.level}{!slot && ` · ${slotNames[row.slot]}`}{row.quality !== undefined && ` · ${qualities[row.quality]?.label}`}
                      {(() => { const market = marketOf?.(row.id); return market && <span className="forge-item-price" title={market.at > 0 ? `Precio visto ${seenWhen(market.at)}` : 'Precio guardado'}> · {kamasText(market.kamas)}{market.at > 0 && ` (${seenWhen(market.at)})`}</span>; })()}</small>
                    {(() => {
                      // At a glance, as on the game's sheet: offensive mastery and elemental resistance of the piece.
                      const chars = characteristicsOf(row.id);
                      const mastery = pieceOffensiveMastery(chars);
                      const resistance = pieceResistanceTotal(chars);
                      return (mastery !== 0 || resistance !== 0) && (
                        <span className="forge-item-score" title="Dominio ofensivo total · resistencia elemental sumada en los 4 elementos">
                          <span><WakfuCharacteristicIcon code="DMG_IN_PERCENT" size={12} /> {fmt(mastery)}</span>
                          <span data-negative={resistance < 0}><WakfuCharacteristicIcon code="RES_IN_PERCENT" size={12} /> {fmt(resistance)}</span>
                        </span>
                      );
                    })()}
                  </span>
                  <span className="forge-deltas">
                    {(sumMasteries.length > 0 || sort === 'mastery_total') && (() => {
                      const total = sumMasteries.length > 0
                        ? combinedMasterySum(characteristicsOf(row.id), sumMasteries)
                        : pieceOffensiveMastery(characteristicsOf(row.id));
                      const wornId = equipped[row.slot];
                      const wornTotal = wornId !== undefined && wornId !== row.id
                        ? (sumMasteries.length > 0
                            ? combinedMasterySum(characteristicsOf(wornId), sumMasteries)
                            : pieceOffensiveMastery(characteristicsOf(wornId)))
                        : null;
                      const diff = wornTotal !== null ? total - wornTotal : null;
                      return (
                        <span
                          className="sum-badge"
                          title={sumMasteries.length > 0
                            ? `Suma combinada de ${sumMasteries.map(k => SUM_MASTERY_OPTIONS.find(o => o[0] === k)?.[1] ?? k).join(' + ')}`
                            : 'Dominio acumulado total de la pieza'}
                        >
                          Σ {fmt(total)}
                          {diff !== null && diff !== 0 ? ` (${diff > 0 ? '+' : ''}${fmt(diff)})` : ''}
                        </span>
                      );
                    })()}
                    {listGems.map(gem => {
                      const value = statValue(row.stats, gem.key);
                      const delta = before ? value - statValue(before, gem.key) : value;
                      if (!delta) return null;
                      return <span key={gem.key} className="delta" data-sign={Math.sign(delta)} data-stat={gem.key}>
                        <WakfuIcon icon={gem.icon} size={13} /> {signed(delta, gem.unit)} {gem.short}
                      </span>;
                    })}
                  </span>
                </button>
                {onSetPrice && (() => {
                  const saved = manualPrices?.[row.id];
                  const market = marketOf?.(row.id);
                  const draft = priceDrafts[row.id];
                  const val = draft !== undefined ? draft : (saved ? String(saved) : '');
                  const commit = (rawText: string) => {
                    const trimmed = rawText.trim();
                    const parsed = trimmed ? Number(trimmed) : null;
                    const kamas = parsed !== null && Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
                    if (kamas !== (saved ?? null)) onSetPrice(row.id, kamas);
                    setPriceDrafts(prev => {
                      const next = { ...prev };
                      delete next[row.id];
                      return next;
                    });
                  };
                  return (
                    <label className="forge-row-price" title="Escribir precio en kamas (Enter para guardar)">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        step={1}
                        aria-label={`Precio en kamas de ${row.name}`}
                        placeholder={market ? String(market.kamas) : 'Precio K'}
                        value={val}
                        onClick={e => e.stopPropagation()}
                        onChange={e => setPriceDrafts(prev => ({ ...prev, [row.id]: e.target.value }))}
                        onBlur={e => commit(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            commit(e.currentTarget.value);
                            e.currentTarget.blur();
                          }
                        }}
                      />
                      <span aria-hidden="true">K</span>
                    </label>
                  );
                })()}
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
          {filtered.length > limit && <li className="forge-empty"><button type="button" className="button secondary compact" onClick={() => setLimits({ rows, count: limit + 40 })}>Mostrar más ({fmt(limit)} de {fmt(filtered.length)})</button></li>}
        </ul>
        </>}
      </section>}
      {itemDetail || emptyDetail}
      </div>

      <section className="forge-panel forge-sheet" aria-label="Estadísticas del conjunto" aria-live="polite">
        <header className="forge-head"><h2>{focusRow ? 'Vista previa' : 'Conjunto'}</h2></header>
        <CharacterSheetView sheet={sheet} after={afterSheet} />
        {!focusRow && <p className="sheet-note">Pasa el ratón por una pieza para compararla.</p>}
      </section>
    </div>
  );
}
