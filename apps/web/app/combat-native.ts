import type { ConsumedItem, DevotionEntry, TurnPace } from './builder-data.ts';
import type { FarmSession } from './farm-session-logic.ts';

export interface NativeCombatSettings {
  hudEnabled: boolean;
  logDirectory?: string | null;
  onlyOverWakfu: boolean;
  autoHideOutOfCombat?: boolean;
  autoHideSeconds?: number;
  hudPreset: 'simple' | 'comfortable' | 'complete' | string;
  counterMode: 'turn' | 'fight' | string;
  showCombo: boolean;
  showMeter: boolean;
  showHeals: boolean;
  showArmor: boolean;
  /** 'compact' (default) or 'classic' (chips, named states, two spell rows). */
  hudLayout?: 'compact' | 'classic' | string;
  /** Active states with icons in the HUD. */
  showStates?: boolean;
  /** Subtle live combat HUD animations (count-up, crit flash, cast pop, combo pulse). */
  hudAnimations?: boolean;
  /** Read the enemy card on its own after a right click in a fight. */
  autoEnemyCard?: boolean;
  /** Farming session in the HUD outside fights. */
  farmHud?: boolean;
  autoDungeonBadge?: boolean;
  /** Read the fight's challenge from the screen at the start and show it big in the HUD. */
  challengeBanner?: boolean;
  /** Let Discord, OBS and screenshots see the HUD. Off by default. */
  hudInCaptures?: boolean;
  onlyAllies: boolean;
  /** Fighters listed in the HUD meter: 'allies' | 'enemies' | 'all'. */
  hudSide?: 'allies' | 'enemies' | 'all' | string | null;
  hudOpacity: number;
  hudScale: number;
  /** Text size multiplier, 0.8–1.8. */
  hudFontScale?: number;
  /** Icon size multiplier, 0.8–2.0. */
  hudIconScale?: number;
  /** Size chosen by resizing the HUD; null fits the content. */
  hudWidth?: number | null;
  hudHeight?: number | null;
  hudX: number | null;
  hudY: number | null;
  obsEnabled: boolean;
  obsPort: number;
  iconMode: 'cloud' | 'local' | string;
  /** Characters whose class portrait is the female one. */
  femaleCharacters?: string[];
  /** Spell order planned for each character's turn, lit in the HUD (`combo-logic.ts`). */
  combos?: { fighter: string; name: string; steps: string[]; icons: string[] }[];
}

export interface NativeIconCacheStatus {
  mode: string;
  cacheDir: string;
  cachedSpells: number;
  totalSpells: number;
  /** Spells whose picture Ankama does not publish. */
  unavailableSpells?: number;
  cachedBreeds: number;
  cachedItems: number;
  downloading: boolean;
  downloadedNow: number;
  downloadTotal: number;
}

export interface NativeHit {
  amount: number;
  element: string;
  target: string;
  blocked: boolean;
}

export interface NativeLabelAmount {
  label: string;
  amount: number;
  element?: string;
}

export interface NativeSpellCast {
  name: string;
  crit: boolean;
  summon: boolean;
  caster: string;
  icon: string | null;
  description?: string | null;
  hits: NativeHit[];
  heals: NativeHit[];
  shields: NativeHit[];
}

export interface NativeTurnRecord {
  turnId: number;
  spells: NativeSpellCast[];
  others: NativeLabelAmount[];
  healOthers: NativeLabelAmount[];
  shieldOthers: NativeLabelAmount[];
}

export interface NativeFighter {
  turnPace?: TurnPace | null;
  name: string;
  isAlly: boolean;
  local: boolean;
  breedId: number | null;
  classKey: string | null;
  classIcon: string | null;
  /** Passives and effects: activations and the damage they did. */
  effects?: { name: string; count: number; damage: number; icon?: string | null; description?: string | null }[];
  /** Damage from spells cast vs bleeds, poisons, glyphs, beacons and passives. */
  damageDirect?: number;
  damageIndirect?: number;
  lastTurnDirect?: number;
  lastTurnIndirect?: number;
  /** Previous turn, including damage that ticked at the start of the enemy turn. */
  prevTurnDamage?: number;
  prevTurnDirect?: number;
  prevTurnIndirect?: number;
  /** Class face from the game install, or the monster picture for enemies. */
  portrait?: string | null;
  /** The player marked this character as female. */
  female?: boolean;
  damage: number;
  healing: number;
  armor: number;
  taken: number;
  kills?: number;
  xp?: number;
  levelsGained?: number;
  /** XP still missing for the next level after this fight. */
  xpToNext?: number | null;
  /** Level reached, when the fight ended with a level-up. */
  level?: number | null;
  lastTurnDamage?: number;
  lastTurnHealing?: number;
  lastTurnArmor?: number;
  lastTurnElements?: { element: string; amount: number }[];
  casts: number;
  crits: number;
  blocks: number;
  elements: { element: string; amount: number }[];
  damageOutside: NativeLabelAmount[];
  healOutside: NativeLabelAmount[];
  shieldOutside: NativeLabelAmount[];
  turns: NativeTurnRecord[];
}

export interface NativeFight {
  id: number | string;
  wakfuFightId: string | null;
  live: boolean;
  saved?: boolean;
  savedId?: number | null;
  startedAt: number;
  endedAt: number | null;
  durationSec: number;
  victory: boolean;
  isNew: boolean;
  totalDamage: number;
  observedDamage?: number;
  totalHealing: number;
  totalArmor: number;
  totalXp?: number;
  kills?: number;
  isBreach?: boolean;
  foes: string[];
  foeTotals: { name: string; damage: number; icon?: string | null }[];
  /** States with a level that are active now, read from the log. */
  states?: { fighter: string; isAlly: boolean; name: string; level: number; source: string | null; icon?: string | null; description?: string | null }[];
  enemies: { name: string; breedId: number; count: number; icon?: string | null }[];
  mobCount: number;
  waves: number;
  /** turnOf/spell: whose turn it was when it failed (the log doesn't name who broke it). */
  challenges: { name: string; passed: boolean; turnOf?: string | null; spell?: string | null; allyTurn?: boolean }[];
  elements: { element: string; amount: number }[];
  fighters: NativeFighter[];
  loot: { name: string; quantity: number; gfxId: number | null; icon: string | null }[];
  consumed?: ConsumedItem[];
  party?: string[];
  devotionPoints?: number;
  kamas: number;
  /** Wakfu's dungeon badge, read on screen at the start or end of the fight. */
  dungeon?: { inDungeon: boolean; stasis: number | null; name?: string | null } | null;
}

export type NativeReaderStatus = 'paused' | 'searching' | 'waiting' | 'error' | 'no_combat' | 'receiving';

/** What the live reader can prove: from searching for Wakfu to counting combat. */
export interface NativeReaderState {
  status: NativeReaderStatus;
  message: string;
  warnings: string[];
}

export const READER_LABELS: Record<NativeReaderStatus, string> = {
  paused: 'Pausado',
  searching: 'Buscando Wakfu',
  waiting: 'Registro sin datos nuevos',
  error: 'Error de lectura',
  no_combat: 'Llegan líneas · sin combate',
  receiving: 'Recibiendo combate',
};

/** Items broken into Polvo / Esquirlas (outside fights). */
export type NativeBreak = {
  at: number;
  objects: number;
  resources: number;
  items: { name: string; quantity: number; icon: string | null }[];
};

export interface NativeCombatState {
  fights: NativeFight[];
  breaks?: NativeBreak[];
  devotion?: DevotionEntry[];
  /** Farming session: kamas, XP and gathering since the player started playing. */
  session?: FarmSession;
  paused: boolean;
  logAvailable: boolean;
  logSource?: string;
  logPath?: string | null;
  reader?: NativeReaderState;
  turnOwner: string | null;
  turnDamage: number;
  settings: NativeCombatSettings;
  obsUrl: string | null;
  obsClients: number;
  iconStatus: NativeIconCacheStatus;
  /** Enemy cards read from the screen (right click in a fight), by fighter name. */
  enemyCard?: {
    status?: 'reading' | 'ok' | 'error' | null;
    fightId?: number | null;
    cards?: Record<string, NativeEnemyCard>;
  } | null;
}

export interface NativeEnemyCard {
  name: string;
  level: number;
  hp: number | null;
  hpMax: number | null;
  ap: [number, number] | null;
  mp: [number, number] | null;
  resistances: { element: 'fire' | 'water' | 'earth' | 'air'; flat: number; percent: number }[];
  weakest: string[];
}

export interface AggregatedSpellRow {
  name: string;
  icon: string | null;
  description: string | null;
  casts: number;
  crits: number;
  hits: number;
  maxHit: number;
  damage: number;
  healing: number;
  armor: number;
  element: string;
  isDot: boolean;
  /** Indirect damage the log tags with this spell's name (beacons, glyphs, effects). */
  linkedIndirect?: number;
  /** Average direct damage by the order it was cast in its turn: 1st, 2nd, 3rd+. */
  byCastIndex?: { avg: number; count: number }[];
}

export function aggregateFighterSpells(fighter: NativeFighter): AggregatedSpellRow[] {
  const map = new Map<string, AggregatedSpellRow>();

  const ensure = (
    name: string,
    icon: string | null,
    description: string | null,
    isDot: boolean,
    element = 'chromatic',
  ) => {
    const key = `${isDot ? 'dot:' : 'sp:'}${name}`;
    let row = map.get(key);
    if (!row) {
      row = { name, icon, description, casts: 0, crits: 0, hits: 0, maxHit: 0, damage: 0, healing: 0, armor: 0, element, isDot };
      map.set(key, row);
    } else {
      if (!row.icon && icon) row.icon = icon;
      if (!row.description && description) row.description = description;
    }
    return row;
  };

  const castOrder = new Map<string, { sum: number; count: number }[]>();
  for (const turn of fighter.turns) {
    const seenInTurn = new Map<string, number>();
    for (const sp of turn.spells) {
      const firstEl = sp.hits[0]?.element ?? sp.heals[0]?.element ?? 'chromatic';
      const row = ensure(sp.name, sp.icon, sp.description ?? null, false, firstEl);
      row.casts += 1;
      // Damage by the order of the cast in the turn: combos grow on repeat casts.
      const nth = Math.min(seenInTurn.get(sp.name) ?? 0, 2);
      seenInTurn.set(sp.name, nth + 1);
      const order = castOrder.get(sp.name) ?? [];
      while (order.length <= nth) order.push({ sum: 0, count: 0 });
      order[nth].sum += sp.hits.reduce((s, h) => s + h.amount, 0);
      order[nth].count += 1;
      castOrder.set(sp.name, order);
      if (sp.crit) row.crits += 1;
      for (const h of sp.hits) {
        row.hits += 1;
        row.damage += h.amount;
        if (h.amount > row.maxHit) row.maxHit = h.amount;
        if (row.element === 'chromatic' && h.element) row.element = h.element;
      }
      for (const h of sp.heals) row.healing += h.amount;
      for (const s of sp.shields) row.armor += s.amount;
    }
    for (const o of turn.others) {
      const row = ensure(o.label, null, null, true, o.element ?? 'chromatic');
      row.hits += 1;
      row.damage += o.amount;
      if (o.amount > row.maxHit) row.maxHit = o.amount;
    }
    for (const h of turn.healOthers) {
      const row = ensure(h.label, null, null, true, 'water');
      row.healing += h.amount;
    }
    for (const s of turn.shieldOthers) {
      const row = ensure(s.label, null, null, true, 'earth');
      row.armor += s.amount;
    }
  }

  for (const o of fighter.damageOutside ?? []) {
    const row = ensure(o.label, null, null, true, o.element ?? 'chromatic');
    row.hits += 1;
    row.damage += o.amount;
    if (o.amount > row.maxHit) row.maxHit = o.amount;
  }
  for (const h of fighter.healOutside ?? []) {
    const row = ensure(h.label, null, null, true, 'water');
    row.healing += h.amount;
  }
  for (const s of fighter.shieldOutside ?? []) {
    const row = ensure(s.label, null, null, true, 'earth');
    row.armor += s.amount;
  }

  // Spell value: its hits plus indirect damage tagged with its name, and the
  // damage of the 1st, 2nd and 3rd+ cast in a turn.
  for (const row of map.values()) {
    if (row.isDot) continue;
    row.linkedIndirect = map.get(`dot:${row.name}`)?.damage ?? 0;
    const order = castOrder.get(row.name) ?? [];
    row.byCastIndex = order.map(o => ({ avg: o.count ? Math.round(o.sum / o.count) : 0, count: o.count }));
  }
  return [...map.values()].sort(
    (a, b) => (b.damage + b.healing + b.armor) - (a.damage + a.healing + a.armor),
  );
}

export function fightTitle(fight: NativeFight): string {
  if (fight.enemies && fight.enemies.length > 0) {
    const top = fight.enemies[0];
    if (fight.enemies.length === 1) {
      return top.count > 1 ? `${top.name} ×${top.count}` : top.name;
    }
    return `${top.name} +${fight.mobCount - top.count}`;
  }
  if (fight.foes && fight.foes.length > 0) {
    return fight.foes.length > 1 ? `${fight.foes[0]} +${fight.foes.length - 1}` : fight.foes[0];
  }
  return `Combate #${fight.id}`;
}

export function formatFightDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function buildNativeFightJournalInput(fight: NativeFight, dungeonName: string) {
  const allies = fight.fighters.filter(f => f.isAlly);
  const enemiesSummary =
    fight.enemies.length > 0
      ? fight.enemies.map(e => (e.count > 1 ? `${e.count}× ${e.name}` : e.name)).join(', ')
      : fight.foes.join(', ');
  const topAlly = [...allies].sort((a, b) => b.damage - a.damage)[0];
  const challengeSummary =
    fight.challenges.length > 0
      ? ` · Retos: ${fight.challenges.map(c => `${c.name} (${c.passed ? 'OK' : 'Fallado'})`).join(', ')}`
      : '';
  const dropsSummary =
    fight.loot.length > 0
      ? ` · Botín: ${fight.loot.slice(0, 6).map(d => `${d.quantity}× ${d.name}`).join(', ')}`
      : '';

  const xpSummary =
    fight.totalXp && fight.totalXp > 0
      ? ` · XP: +${fight.totalXp.toLocaleString('es-CO')}`
      : '';
  const killsSummary =
    fight.kills && fight.kills > 0 ? ` · ${fight.kills} bajas` : '';
  const prefix = fight.isBreach ? 'Brecha · ' : '';

  return {
    dungeon: dungeonName.trim() || `${prefix}${fightTitle(fight)}`,
    stasis: 1,
    durationMin: Math.max(1, Math.round(fight.durationSec / 60)),
    outcome: (fight.victory ? 'victory' : 'defeat') as 'victory' | 'defeat',
    kamasLoot: fight.kamas,
    notes: `${enemiesSummary || 'Combate'} · Daño total: ${fight.totalDamage.toLocaleString('es-CO')} PdV${topAlly ? ` · MVP: ${topAlly.name} (${topAlly.damage.toLocaleString('es-CO')})` : ''}${fight.waves > 1 ? ` · ${fight.waves} oleadas` : ''}${killsSummary}${xpSummary}${challengeSummary}${dropsSummary}`,
  };
}

export function normalizeItemKey(name: string): string {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export interface LootValuationItem {
  name: string;
  quantity: number;
  unitPrice: number | null;
  totalPrice: number | null;
}

export interface FightLootValuation {
  totalEstimatedKamas: number;
  pricedCount: number;
  totalCount: number;
  byName: Record<string, LootValuationItem>;
}

/**
 * Builds a normalized `itemName -> latest unit price (kamas)` map purely from the user's
 * own Libro y Logs (Market) trades and priced Catalog equipment. Never invents prices.
 */
export function buildMarketPriceBook(
  records: { kind: string; item_id?: number; quantity?: number; kamas?: number; occurred_at?: number }[],
  itemNamesById: Map<number, string>,
  catalogPrices?: { item_id: number; kamas: number | null }[],
): Map<string, number> {
  const prices = new Map<string, number>();

  // Base fallback: priced items from active catalog
  if (catalogPrices) {
    for (const entry of catalogPrices) {
      if (entry.kamas && entry.kamas > 0) {
        const name = itemNamesById.get(entry.item_id);
        if (name) {
          const key = normalizeItemKey(name);
          if (key) prices.set(key, Math.round(entry.kamas));
        }
      }
    }
  }

  // User's own Market Ledger trades take precedence (most recent first)
  const sortedTrades = records
    .filter(r => (r.kind === 'sale' || r.kind === 'purchase') && r.item_id && r.quantity && r.quantity > 0 && r.kamas && r.kamas > 0)
    .sort((a, b) => (a.occurred_at ?? 0) - (b.occurred_at ?? 0));

  for (const trade of sortedTrades) {
    const name = itemNamesById.get(trade.item_id!);
    if (!name) continue;
    const key = normalizeItemKey(name);
    if (!key) continue;
    const unit = Math.round(trade.kamas! / trade.quantity!);
    if (unit > 0) prices.set(key, unit);
  }

  return prices;
}

export function estimateFightLootValue(
  fight: NativeFight,
  priceBook: Map<string, number>,
): FightLootValuation {
  const byName: Record<string, LootValuationItem> = {};
  let totalEstimatedKamas = 0;
  let pricedCount = 0;

  for (const drop of fight.loot) {
    const unitPrice = priceBook.get(normalizeItemKey(drop.name)) ?? null;
    const totalPrice = unitPrice !== null ? unitPrice * drop.quantity : null;
    if (totalPrice !== null) {
      totalEstimatedKamas += totalPrice;
      pricedCount += 1;
    }
    byName[drop.name] = {
      name: drop.name,
      quantity: drop.quantity,
      unitPrice,
      totalPrice,
    };
  }

  return {
    totalEstimatedKamas,
    pricedCount,
    totalCount: fight.loot.length,
    byName,
  };
}

export interface FightComparisonMetric {
  label: string;
  a: number;
  b: number;
  delta: number;
  deltaPct: number | null;
  unit?: string;
}

export interface SpellComparisonRow {
  name: string;
  icon: string | null;
  damageA: number;
  damageB: number;
  delta: number;
}

export interface FightComparison {
  metrics: FightComparisonMetric[];
  spells: SpellComparisonRow[];
}

function summarizeFightForCompare(fight: NativeFight) {
  const allies = fight.fighters.filter(f => f.isAlly);
  const pool = allies.length > 0 ? allies : fight.fighters;
  const maxTurns = Math.max(1, ...pool.map(f => f.turns.length));
  const casts = pool.reduce((s, f) => s + f.casts, 0);
  const crits = pool.reduce((s, f) => s + f.crits, 0);
  const critPct = casts > 0 ? Math.round((crits / casts) * 100) : 0;
  const dmgPerTurn = Math.round(fight.totalDamage / maxTurns);

  const spellMap = new Map<string, { icon: string | null; damage: number }>();
  for (const f of pool) {
    for (const sp of aggregateFighterSpells(f)) {
      const prev = spellMap.get(sp.name);
      spellMap.set(sp.name, {
        icon: prev?.icon ?? sp.icon,
        damage: (prev?.damage ?? 0) + sp.damage,
      });
    }
  }
  return { dmgPerTurn, critPct, spellMap };
}

export function compareFights(fightA: NativeFight, fightB: NativeFight): FightComparison {
  const a = summarizeFightForCompare(fightA);
  const b = summarizeFightForCompare(fightB);

  const makeMetric = (label: string, va: number, vb: number, unit?: string): FightComparisonMetric => ({
    label,
    a: va,
    b: vb,
    delta: va - vb,
    deltaPct: vb > 0 ? Math.round(((va - vb) / vb) * 1000) / 10 : null,
    unit,
  });

  const metrics: FightComparisonMetric[] = [
    makeMetric('Daño total', fightA.totalDamage, fightB.totalDamage, 'PdV'),
    makeMetric('Daño / turno', a.dmgPerTurn, b.dmgPerTurn, 'PdV/t'),
    makeMetric('% Crítico', a.critPct, b.critPct, '%'),
    makeMetric('Curas', fightA.totalHealing, fightB.totalHealing, 'PdV'),
    makeMetric('Armadura', fightA.totalArmor, fightB.totalArmor),
    makeMetric('Duración', fightA.durationSec, fightB.durationSec, 's'),
  ];

  const allSpellNames = new Set([...a.spellMap.keys(), ...b.spellMap.keys()]);
  const spells: SpellComparisonRow[] = [...allSpellNames]
    .map(name => {
      const sa = a.spellMap.get(name);
      const sb = b.spellMap.get(name);
      const damageA = sa?.damage ?? 0;
      const damageB = sb?.damage ?? 0;
      return {
        name,
        icon: sa?.icon ?? sb?.icon ?? null,
        damageA,
        damageB,
        delta: damageA - damageB,
      };
    })
    .filter(row => row.damageA > 0 || row.damageB > 0)
    .sort((x, y) => Math.max(y.damageA, y.damageB) - Math.max(x.damageA, x.damageB))
    .slice(0, 10);

  return { metrics, spells };
}

export type TauriCombatBridge = {
  core: {
    invoke<T = unknown>(command: string, args?: Record<string, unknown>): Promise<T>;
  };
  event?: {
    listen<T = unknown>(event: string, handler: (event: { payload: T }) => void): Promise<() => void>;
  };
};

export function getTauriBridge(): TauriCombatBridge | null {
  const win = typeof window !== 'undefined' ? (window as unknown as { __TAURI__?: TauriCombatBridge }) : null;
  return win?.__TAURI__?.core ? win.__TAURI__ : null;
}
