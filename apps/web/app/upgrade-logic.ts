/**
 * «Mejorar mi build»: starting from what the character wears (read from the game), every
 * single-piece change the Armador's goals allow, scored on the sheet it gives and ranked.
 * A change costs the piece (0 if owned) and the shards on the piece that leaves: they stay
 * on it in the game, so the new one starts with empty sockets.
 */
import type { Characteristics, IndexItem, PieceEnchantment } from './builder-data.ts';
import { resolveRandomElements, usualElements } from './enchantments-logic.ts';
import { setSheet, type ForgeForm, type Priority } from './set-forge-logic.ts';

export type UpgradeForm = Pick<ForgeForm, 'elements' | 'reach' | 'extras' | 'priorities' | 'targets' | 'maxQuality' | 'allowNation' | 'onlyOwned'>;

export type UpgradeInput = {
  level: number;
  equipped: Record<number, number>;
  items: IndexItem[];
  form: UpgradeForm;
  base: Record<string, number>;
  hpPercent?: number;
  /** Shards per equipped slot (what they add and how many): they leave with the piece. */
  shardsBySlot: Record<number, { characteristics: Characteristics; count: number }>;
  /** Elements chosen for «de N elementos» on the worn pieces (per slot). */
  enchantments?: Record<number, PieceEnchantment>;
  /** Slots the player locked (📌): never changed. */
  locked: Set<number>;
  excluded: Set<number>;
  prices: Map<number, number>;
  owned: (itemId: number) => boolean;
};

export type SheetGain = { mastery: number; resistance: number; hp: number; ap: number; mp: number; range: number; wp: number; critical: number };

export type Upgrade = {
  slot: number;
  from?: number;
  to: number;
  /** Score points gained (same scale as `sheetScore`). */
  gain: number;
  delta: SheetGain;
  /** Kamas to buy it: 0 if owned, null if no price is known. */
  kamas: number | null;
  owned: boolean;
  /** Shards left behind on the old piece (count). */
  lostShards: number;
  /** Other slot emptied by a two-handed weapon. */
  frees?: number;
};

// Rough exchange rates between stats, so one number can rank changes: 1 elemental mastery =
// 1 flat resistance (average of the four) = 10 HP. AP and MP are worth far more than any
// stat line, as in the game.
const VALUE: Record<keyof SheetGain | 'dodge' | 'tackle' | 'initiative', number> = {
  mastery: 1, resistance: 1, hp: 0.1, critical: 8, range: 40, wp: 20, ap: 150, mp: 100, dodge: 0.25, tackle: 0.25, initiative: 0.3,
};

/** The Armador's priorities weigh more in their order: 1st ×3, 2nd ×2, 3rd ×1.5, the rest ×1. */
function weight(priorities: Priority[], key: Priority): number {
  const at = priorities.indexOf(key);
  return at === 0 ? 3 : at === 1 ? 2 : at === 2 ? 1.5 : 1;
}

type Sheet = ReturnType<typeof setSheet>;

export function sheetGains(sheet: Sheet): SheetGain {
  const t = sheet.totals;
  return {
    mastery: sheet.mastery,
    resistance: Math.round(sheet.resistance.reduce((a, b) => a + b, 0) / 4),
    hp: t.hp ?? 0, ap: t.ap ?? 0, mp: t.mp ?? 0, range: t.range ?? 0, wp: t.wp ?? 0, critical: t.critical ?? 0,
  };
}

export function sheetScore(sheet: Sheet, priorities: Priority[]): number {
  const g = sheetGains(sheet);
  const t = sheet.totals;
  return g.mastery * VALUE.mastery * weight(priorities, 'mastery')
    + g.resistance * VALUE.resistance * weight(priorities, 'resistance')
    + g.hp * VALUE.hp * weight(priorities, 'hp')
    + g.critical * VALUE.critical * weight(priorities, 'critical')
    + g.range * VALUE.range * weight(priorities, 'range')
    + g.wp * VALUE.wp * weight(priorities, 'wp')
    + (t.dodge ?? 0) * VALUE.dodge * weight(priorities, 'dodge')
    + (t.tackle ?? 0) * VALUE.tackle * weight(priorities, 'tackle')
    + (t.initiative ?? 0) * VALUE.initiative * weight(priorities, 'initiative')
    + g.ap * VALUE.ap + g.mp * VALUE.mp;
}

function sheetOf(input: UpgradeInput, pieces: Record<number, number>, byId: Map<number, IndexItem>): Sheet {
  const usual = usualElements(input.enchantments);
  return setSheet([
    // A worn piece keeps the elements chosen for it; a new one takes the ones the player
    // usually picks (as the game offers), else it is guessed as in the Armador.
    ...Object.entries(pieces).map(([slot, id]) => {
      const item = byId.get(id);
      const worn = pieces[Number(slot)] === input.equipped[Number(slot)];
      return item && { ...item, characteristics: resolveRandomElements(item.characteristics, worn ? input.enchantments?.[Number(slot)] : undefined, usual) };
    }),
    ...Object.entries(input.shardsBySlot).filter(([slot]) => pieces[Number(slot)] === input.equipped[Number(slot)]).map(([, shards]) => ({ characteristics: shards.characteristics })),
  ], input.form, input.base, input.hpPercent ?? 0);
}

/**
 * Best single changes, highest gain first. A change is left out when it:
 * - touches a locked slot, or uses an excluded piece;
 * - drops AP, MP, range or WP below the Armador's goal when the current set meets it;
 * - breaks the one-epic / one-relic rule, or puts the same ring twice.
 */
export function suggestUpgrades(input: UpgradeInput, limit = 12): Upgrade[] {
  const byId = new Map(input.items.map(item => [item.item_id, item]));
  const now = sheetOf(input, input.equipped, byId);
  const nowScore = sheetScore(now, input.form.priorities);
  const nowGain = sheetGains(now);
  const goals = input.form.targets;
  const out: Upgrade[] = [];
  const slots = new Set(input.items.flatMap(item => item.slot_ids));
  for (const slot of slots) {
    if (input.locked.has(slot)) continue;
    const from = input.equipped[slot];
    // A slot blocked by a two-handed weapon is not free to fill.
    if (from === undefined && Object.entries(input.equipped).some(([s, id]) => Number(s) !== slot && byId.get(id)?.blocked_slots.includes(slot))) continue;
    for (const item of input.items) {
      if (!item.slot_ids.includes(slot) || item.item_id === from || !item.characteristics) continue;
      if (item.level > input.level || input.excluded.has(item.item_id)) continue;
      if (item.nation && !input.form.allowNation) continue;
      if (input.form.maxQuality != null && (item.quality ?? 0) > input.form.maxQuality && !input.owned(item.item_id)) continue;
      if (input.form.onlyOwned && !input.owned(item.item_id)) continue;
      if (Object.entries(input.equipped).some(([s, id]) => Number(s) !== slot && id === item.item_id)) continue;
      const pieces = { ...input.equipped, [slot]: item.item_id };
      let frees: number | undefined;
      for (const blocked of item.blocked_slots) {
        if (pieces[blocked] === undefined) continue;
        if (input.locked.has(blocked)) { frees = -1; break; }
        delete pieces[blocked];
        frees = blocked;
      }
      if (frees === -1) continue;
      const rare = (rarity: IndexItem['rarity']) => Object.values(pieces).filter(id => byId.get(id)?.rarity === rarity).length;
      if (rare('epic') > 1 || rare('relic') > 1) continue;
      const sheet = sheetOf(input, pieces, byId);
      const next = sheetGains(sheet);
      const keepsGoal = (key: 'ap' | 'mp' | 'range' | 'wp') => !(goals[key] > 0 && nowGain[key] >= goals[key] && next[key] < goals[key]);
      if (!keepsGoal('ap') || !keepsGoal('mp') || !keepsGoal('range') || !keepsGoal('wp')) continue;
      const gain = sheetScore(sheet, input.form.priorities) - nowScore;
      if (gain <= 0) continue;
      const owned = input.owned(item.item_id);
      const lostShards = [slot, ...(frees !== undefined ? [frees] : [])]
        .reduce((sum, s) => sum + (input.shardsBySlot[s]?.count ?? 0), 0);
      out.push({
        slot, from, to: item.item_id, gain: Math.round(gain), owned, lostShards, ...(frees !== undefined ? { frees } : {}),
        kamas: owned ? 0 : input.prices.get(item.item_id) ?? null,
        delta: Object.fromEntries(Object.entries(next).map(([key, value]) => [key, value - nowGain[key as keyof SheetGain]])) as SheetGain,
      });
    }
  }
  // The best change per piece first, so one slot does not fill the whole list.
  out.sort((a, b) => b.gain - a.gain);
  const perSlot = new Map<number, number>();
  return out.filter(change => {
    const seen = perSlot.get(change.slot) ?? 0;
    perSlot.set(change.slot, seen + 1);
    return seen < 3;
  }).slice(0, limit);
}

/** Gain per million kamas, for «mejor precio»: owned changes first, unpriced last. */
export function valueForMoney(change: Pick<Upgrade, 'gain' | 'kamas'>): number {
  if (change.kamas === 0) return Number.POSITIVE_INFINITY;
  if (change.kamas === null) return -1;
  return change.gain / (change.kamas / 1_000_000);
}
