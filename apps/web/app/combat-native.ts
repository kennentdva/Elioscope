export interface NativeCombatSettings {
  hudEnabled: boolean;
  onlyOverWakfu: boolean;
  hudPreset: 'simple' | 'comfortable' | 'complete' | string;
  counterMode: 'turn' | 'fight' | string;
  showCombo: boolean;
  showMeter: boolean;
  showHeals: boolean;
  showArmor: boolean;
  onlyAllies: boolean;
  hudOpacity: number;
  hudScale: number;
  hudX: number | null;
  hudY: number | null;
  obsEnabled: boolean;
  obsPort: number;
  iconMode: 'cloud' | 'local' | string;
}

export interface NativeIconCacheStatus {
  mode: string;
  cacheDir: string;
  cachedSpells: number;
  totalSpells: number;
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
  name: string;
  isAlly: boolean;
  local: boolean;
  breedId: number | null;
  classKey: string | null;
  classIcon: string | null;
  damage: number;
  healing: number;
  armor: number;
  taken: number;
  kills?: number;
  xp?: number;
  levelsGained?: number;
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
  totalHealing: number;
  totalArmor: number;
  totalXp?: number;
  kills?: number;
  isBreach?: boolean;
  foes: string[];
  foeTotals: { name: string; damage: number }[];
  enemies: { name: string; breedId: number; count: number }[];
  mobCount: number;
  waves: number;
  challenges: { name: string; passed: boolean }[];
  elements: { element: string; amount: number }[];
  fighters: NativeFighter[];
  loot: { name: string; quantity: number; gfxId: number | null; icon: string | null }[];
  kamas: number;
}

export interface NativeCombatState {
  fights: NativeFight[];
  paused: boolean;
  logAvailable: boolean;
  turnOwner: string | null;
  turnDamage: number;
  settings: NativeCombatSettings;
  obsUrl: string | null;
  obsClients: number;
  iconStatus: NativeIconCacheStatus;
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

  for (const turn of fighter.turns) {
    for (const sp of turn.spells) {
      const firstEl = sp.hits[0]?.element ?? sp.heals[0]?.element ?? 'chromatic';
      const row = ensure(sp.name, sp.icon, sp.description ?? null, false, firstEl);
      row.casts += 1;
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
