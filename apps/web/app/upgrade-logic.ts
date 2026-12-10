/**
 * «Mejorar mi build»: starting from what the character wears (read from the game), every
 * single-piece change or epic/relic relocation the Armador's goals allow, scored on its final sheet.
 * Shards stay on the pieces that leave, so replacements start with empty sockets.
 */
import type { Characteristics, IndexItem, PieceEnchantment } from './builder-data.ts';
import { isSocketableSlot, maxShardLevel, resolveRandomElements, shardCumulativeCost, shardValue, usualElements } from './enchantments-logic.ts';
import { rankOffers, type MarketOffer } from './market-scan-logic.ts';
import { flatForPercent, setSheet, type ForgeForm, type Priority } from './set-forge-logic.ts';

export type UpgradeForm = Pick<ForgeForm, 'classId' | 'elements' | 'reach' | 'extras' | 'priorities' | 'targets' | 'maxQuality' | 'allowNation' | 'onlyOwned'>;
export type UpgradeMinimums = Pick<ForgeForm['targets'], 'ap' | 'mp' | 'range' | 'wp' | 'resistance'> & { maxResistanceLoss: number };

export type ResistanceShardNeed = { slot: number; element: number; shardId: number; color: 1 | 2 | 3; level: number; gain: number; esquirlas: number };
export type ResistancePreparation = { shards: ResistanceShardNeed[]; esquirlas: number };

// Resistance shard definitions ordered by element: 0 fire, 1 water, 2 earth, 3 air.
const RES_SHARDS: readonly { shardId: number; color: 1 | 2 | 3 }[] = [
  { shardId: 27105, color: 2 },
  { shardId: 27106, color: 3 },
  { shardId: 27107, color: 1 },
  { shardId: 27108, color: 3 },
];

/**
 * Minimum resistance shards needed in the changed piece(s) to recover every element up to
 * `requiredPercent`, using exact game shard curves and double-bonus slots. Returns `null` when
 * even filling every socket on the changed piece(s) with max-level resistance shards is not enough.
 */
export function planResistancePreparation(
  currentResistance: readonly number[],
  requiredPercent: readonly number[],
  slots: readonly { slot: number; level: number; noShards?: boolean }[],
): ResistancePreparation | null {
  const deficit = requiredPercent.map((pct, e) => Math.max(0, flatForPercent(pct) - (currentResistance[e] ?? 0)));
  if (deficit.every(d => d <= 0)) return { shards: [], esquirlas: 0 };
  const available = slots
    .filter(s => isSocketableSlot(s.slot, s.noShards) && maxShardLevel(s.level) > 0)
    .map(s => ({ ...s, cap: maxShardLevel(s.level), used: 0 }));
  const shards: ResistanceShardNeed[] = [];
  let esquirlas = 0;

  while (deficit.some(d => d > 0)) {
    // Cover the largest remaining resistance deficit first.
    let element = 0;
    for (let e = 1; e < 4; e++) if (deficit[e] > deficit[element]) element = e;
    const { shardId, color } = RES_SHARDS[element];
    const open = available.filter(s => s.used < 4);
    if (!open.length) return null;
    // Prefer the slot where this resistance shard gives the most (doubled slots first).
    open.sort((a, b) => shardValue(shardId, b.cap, b.slot, b.level) - shardValue(shardId, a.cap, a.slot, a.level));
    const chosen = open[0];
    let lv = chosen.cap;
    for (let candidate = 1; candidate <= chosen.cap; candidate++) {
      if (shardValue(shardId, candidate, chosen.slot, chosen.level) >= deficit[element]) {
        lv = candidate;
        break;
      }
    }
    const gain = shardValue(shardId, lv, chosen.slot, chosen.level);
    if (gain <= 0) return null;
    const cost = shardCumulativeCost(lv);
    chosen.used++;
    deficit[element] -= gain;
    esquirlas += cost;
    shards.push({ slot: chosen.slot, element, shardId, color, level: lv, gain, esquirlas: cost });
  }
  return { shards, esquirlas };
}

/** The Mercadillo shows occupied sockets but not the shard's identity or level. */
export function preparationQuote(offers: MarketOffer[], wanted: number[], shards: number, costs: { owned: boolean; socket: number | null; shard: number | null }) {
  const offer = costs.owned ? undefined : rankOffers(offers, wanted, costs.socket)[0];
  const unidentified = Boolean(offer?.unidentified);
  const missingSockets = offer?.missing ?? 0;
  const socketsPending = costs.owned ? wanted.length > 0 : missingSockets > 0 && costs.socket === null;
  const shardsPending = shards > 0 && costs.shard === null;
  const subtotal = (offer?.total ?? 0) + shards * (costs.shard ?? 0);
  return { offer, subtotal, missingSockets, unidentified, socketsPending, shardsPending, total: (costs.owned || offer) && !socketsPending && !shardsPending ? subtotal : null };
}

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
  /** Mandatory pieces the player wants to build around (slot -> item_id), even if not worn yet. */
  required?: Record<number, number>;
  excluded: Set<number>;
  prices: Map<number, number>;
  owned: (itemId: number) => boolean;
  plans?: { cost: (slot: number, itemId: number) => number | null; budget: number | null; minimums?: UpgradeMinimums };
};

export type SheetGain = { mastery: number; resistance: number; hp: number; ap: number; mp: number; range: number; wp: number; critical: number };

export type Upgrade = {
  slot: number;
  from?: number;
  to: number;
  pieces: Record<number, number>;
  changedSlots: number[];
  companion?: { slot: number; from?: number; to: number; rarity: 'epic' | 'relic' };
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
  /** Present when resistance minimums are only met after installing resistance shards. */
  preparation?: ResistancePreparation;
};

export function upgradeSheets(input: UpgradeInput, plan: Upgrade, byId?: Map<number, IndexItem>) {
  const lookup = byId ?? new Map(input.items.map(item => [item.item_id, item]));
  return { before: sheetOf(input, input.equipped, lookup), after: sheetOf(input, plan.pieces, lookup) };
}

export function defaultUpgradeMinimums(input: UpgradeInput, byId?: Map<number, IndexItem>): UpgradeMinimums {
  const lookup = byId ?? new Map(input.items.map(item => [item.item_id, item]));
  const current = sheetGains(sheetOf(input, input.equipped, lookup));
  const { targets } = input.form;
  return { ap: current.ap, mp: Math.min(current.mp, targets.mp), wp: Math.min(current.wp, targets.wp),
    range: Math.min(current.range, targets.range), resistance: targets.resistance, maxResistanceLoss: 3 };
}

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

function sheetOf(input: UpgradeInput, pieces: Record<number, number>, byId: Map<number, IndexItem>, usual = usualElements(input.enchantments)): Sheet {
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
 * Best changes, highest gain first. A change is left out when it:
 * - touches a locked slot, or uses an excluded piece;
 * - drops AP, MP, range or WP below the goal or worsens an existing shortfall;
 * - breaks the one-epic / one-relic rule, removes either rarity without a replacement, or repeats an item.
 */
export function suggestUpgrades(input: UpgradeInput, limit = 12): Upgrade[] {
  const search = upgradeSearch(input, limit);
  let step = search.next();
  while (!step.done) step = search.next();
  return step.value;
}

/** Let the browser render and handle input between batches on large catalogs. */
export async function suggestUpgradesInBatches(input: UpgradeInput, limit: number): Promise<Upgrade[]> {
  const search = upgradeSearch(input, limit);
  let start = performance.now();
  for (let step = search.next(); ; step = search.next()) {
    if (step.done) return step.value;
    if (performance.now() - start >= 32) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      start = performance.now();
    }
  }
}

function* upgradeSearch(input: UpgradeInput, limit: number): Generator<void, Upgrade[]> {
  const byId = new Map(input.items.map(item => [item.item_id, item]));
  const usual = usualElements(input.enchantments);
  const now = sheetOf(input, input.equipped, byId, usual);
  const nowScore = sheetScore(now, input.form.priorities);
  const nowGain = sheetGains(now);
  const goals = input.form.targets;
  const out: Upgrade[] = [];
  const seeds = new Map<number, Upgrade[]>();
  const minimums = input.plans?.minimums;
  const required = input.required ?? {};
  const requiredSlots = new Set(Object.keys(required).map(Number));
  const locked = new Set([...input.locked, ...requiredSlots]);
  const basePieces: Record<number, number> = { ...input.equipped };
  for (const [slotKey, id] of Object.entries(required)) basePieces[Number(slotKey)] = id;
  const available = input.items.filter(item => item.characteristics && item.level <= input.level
    && !input.excluded.has(item.item_id) && (!item.nation || input.form.allowNation)
    && (!input.form.onlyOwned || input.owned(item.item_id))
    && (input.form.maxQuality == null || (item.quality ?? 0) <= input.form.maxQuality || input.owned(item.item_id)));
  const worn = Object.entries(input.equipped).map(([slot, id]) => ({ slot: Number(slot), id, item: byId.get(id) }));
  const rareKinds = ['epic', 'relic'] as const;
  const rareOptions = {
    epic: available.filter(item => item.rarity === 'epic'),
    relic: available.filter(item => item.rarity === 'relic'),
  };
  const priceOf = (slot: number, id: number) => input.plans ? input.plans.cost(slot, id) : input.owned(id) ? 0 : input.prices.get(id) ?? null;

  function evaluatePieces(
    rawPieces: Record<number, number>,
    primarySlot: number,
    placedInput: number[],
    companion?: Upgrade['companion'],
    collectSeed = false,
  ): Upgrade | undefined {
    const pieces = { ...rawPieces };
    const placed = [...new Set([...Object.keys(required).map(Number), ...placedInput])];
    let frees: number | undefined;
    for (const position of placed) {
      for (const blocked of byId.get(pieces[position])?.blocked_slots ?? []) {
        if (pieces[blocked] === undefined) continue;
        if (locked.has(blocked) || placed.includes(blocked)) return;
        delete pieces[blocked];
        frees = blocked;
      }
    }
    const nextPieces = Object.entries(pieces).map(([position, id]) => ({ slot: Number(position), id, item: byId.get(id) }));
    if (nextPieces.some(piece => piece.item?.blocked_slots.some(blocked => pieces[blocked] !== undefined))) return;
    const names = nextPieces.map(piece => piece.item?.name || piece.id);
    if (new Set(names).size !== names.length) return;
    for (const rarity of rareKinds) {
      const count = nextPieces.filter(piece => piece.item?.rarity === rarity).length;
      if (count > 1 || (count === 0 && worn.some(piece => piece.item?.rarity === rarity))) return;
    }
    const sheet = sheetOf(input, pieces, byId, usual);
    const next = sheetGains(sheet);
    const keepsGoal = (key: 'ap' | 'mp' | 'range' | 'wp') => minimums
      ? next[key] >= minimums[key]
      : goals[key] <= 0 || next[key] >= Math.min(goals[key], nowGain[key]);
    const keepsStats = keepsGoal('ap') && keepsGoal('mp') && keepsGoal('range') && keepsGoal('wp');
    let preparation: ResistancePreparation | undefined;
    let meetsRes = true;
    if (minimums) {
      const requiredPercent = [0, 1, 2, 3].map(element => Math.max(minimums.resistance, now.resistancePercent[element] - minimums.maxResistanceLoss));
      meetsRes = sheet.resistancePercent.every((percent, element) => percent >= requiredPercent[element]);
      if (!meetsRes && keepsStats) {
        const prep = planResistancePreparation(
          sheet.resistance,
          requiredPercent,
          placed.filter(position => pieces[position] !== undefined).map(position => ({ slot: position, level: byId.get(pieces[position])?.level ?? input.level, noShards: byId.get(pieces[position])?.no_shards })),
        );
        if (prep && prep.shards.length > 0) {
          preparation = prep;
          meetsRes = true;
        }
      }
    }
    const meetsGoals = keepsStats && meetsRes;
    const gain = sheetScore(sheet, input.form.priorities) - nowScore;
    const minGain = requiredSlots.size > 0 ? Number.NEGATIVE_INFINITY : 0;
    if (!collectSeed && (!meetsGoals || gain <= minGain)) return;
    const changedPlaced = placed.filter(position => pieces[position] !== undefined && pieces[position] !== input.equipped[position]);
    const costs = changedPlaced.map(position => priceOf(position, pieces[position]));
    const changedSlots = [...new Set([...changedPlaced, ...worn.filter(piece => pieces[piece.slot] !== piece.id).map(piece => piece.slot)])].sort((a, b) => a - b);
    if (!changedSlots.length) return;
    const lostShards = worn.reduce((sum, piece) => sum + (pieces[piece.slot] === piece.id ? 0 : input.shardsBySlot[piece.slot]?.count ?? 0), 0);
    const to = pieces[primarySlot] ?? pieces[changedSlots[0]];
    const slot = pieces[primarySlot] !== undefined ? primarySlot : changedSlots[0];
    const change: Upgrade = {
      slot, from: input.equipped[slot], to, pieces, changedSlots, companion, gain: Math.round(gain), lostShards, frees,
      ...(preparation ? { preparation } : {}),
      owned: changedPlaced.every(position => input.owned(pieces[position])),
      kamas: costs.reduce<number | null>((sum, cost) => sum === null || cost === null ? null : sum + cost, 0),
      delta: Object.fromEntries(Object.entries(next).map(([key, value]) => [key, value - nowGain[key as keyof SheetGain]])) as SheetGain,
    };
    if (collectSeed) {
      const candidates = seeds.get(slot) ?? [];
      candidates.push(change);
      seeds.set(slot, candidates);
    }
    return meetsGoals && gain > minGain ? change : undefined;
  }

  function evaluate(slot: number, item: IndexItem, companion?: Upgrade['companion'], extra?: Upgrade): Upgrade | undefined {
    const pieces = { ...basePieces, [slot]: item.item_id };
    if (companion) pieces[companion.slot] = companion.to;
    if (extra) { if (companion || extra.slot === slot || extra.companion) return; pieces[extra.slot] = extra.to; }
    const placed = [slot, ...(companion ? [companion.slot] : []), ...(extra ? [extra.slot] : [])];
    return evaluatePieces(pieces, slot, placed, companion, Boolean(input.plans && !companion && !extra));
  }

  if (requiredSlots.size > 0) {
    const firstRequired = [...requiredSlots][0];
    const directReq = evaluatePieces(basePieces, firstRequired, [...requiredSlots]);
    if (directReq) out.push(directReq);
  }

  for (const item of available) {
    for (const slot of item.slot_ids) {
      if (locked.has(slot) || basePieces[slot] === item.item_id) continue;
      const previousRarity = byId.get(basePieces[slot])?.rarity;
      const rarityAlreadyCovered = previousRarity !== undefined && previousRarity !== 'ordinary'
        && Object.entries(basePieces).some(([s, id]) => Number(s) !== slot && byId.get(id)?.rarity === previousRarity);
      if (previousRarity === undefined || previousRarity === 'ordinary' || previousRarity === item.rarity || rarityAlreadyCovered) {
        const proposal = evaluate(slot, item);
        if (proposal) out.push(proposal);
      } else if (item.rarity === 'ordinary') {
        const best = new Map<string, Upgrade>();
        let relocations = 0;
        for (const replacement of rareOptions[previousRarity]) {
          for (const position of replacement.slot_ids) {
            if (slot === position || locked.has(position)) continue;
            const proposal = evaluate(slot, item, { slot: position, from: basePieces[position], to: replacement.item_id, rarity: previousRarity });
            if (++relocations % 64 === 0) yield;
            if (!proposal) continue;
            const budget = input.plans?.budget;
            const key = !input.plans ? 'gain' : proposal.kamas === null ? 'unknown'
              : budget != null && proposal.kamas > budget ? 'over' : 'affordable';
            if (!best.has(key) || proposal.gain > best.get(key)!.gain) best.set(key, proposal);
          }
        }
        out.push(...best.values());
      }
    }
    yield;
  }
  if (input.plans) {
    const budget = input.plans.budget;
    const picks = new Set<Upgrade>();
    const perSlotBeam = new Map<number, Upgrade[]>();
    for (const [slot, candidates] of seeds) {
      const affordable = candidates.filter(change => change.kamas !== null && (budget === null || change.kamas <= budget));
      const slotTop = new Set<Upgrade>();
      for (const change of candidates.toSorted((a, b) => b.gain - a.gain).slice(0, 2)) { picks.add(change); slotTop.add(change); }
      for (const change of affordable.toSorted((a, b) => b.gain - a.gain).slice(0, 4)) { picks.add(change); slotTop.add(change); }
      for (const change of affordable.toSorted((a, b) => valueForMoney(b) - valueForMoney(a)).slice(0, 2)) { picks.add(change); slotTop.add(change); }
      for (const key of ['ap', 'mp', 'wp', 'range', 'resistance'] as const) {
        const best = candidates.reduce((a, b) => b.delta[key] > a.delta[key] || (b.delta[key] === a.delta[key] && b.gain > a.gain) ? b : a);
        if (best.delta[key] > 0) picks.add(best);
      }
      perSlotBeam.set(slot, [...slotTop].slice(0, 4));
    }
    const shortlist = [...picks];
    const seen = new Set<string>(out.map(plan => Object.entries(plan.pieces).sort((a, b) => Number(a[0]) - Number(b[0])).map(([s, id]) => `${s}:${id}`).join(',')));
    const record = (plan: Upgrade | undefined) => {
      if (!plan) return false;
      const key = Object.entries(plan.pieces).sort((a, b) => Number(a[0]) - Number(b[0])).map(([s, id]) => `${s}:${id}`).join(',');
      if (seen.has(key)) return false;
      seen.add(key);
      out.push(plan);
      return true;
    };
    for (const [index, first] of shortlist.entries()) {
      for (const second of shortlist.slice(index + 1)) {
        const item = byId.get(first.to);
        if (!item) continue;
        record(evaluate(first.slot, item, undefined, second));
      }
      yield;
    }
    // Beam search for complete multi-piece set upgrades (3..N slots combined within budget & minimums).
    const slotEntries = [...perSlotBeam.entries()];
    let beam: Upgrade[] = [
      ...out.filter(plan => plan.kamas !== null && (budget === null || plan.kamas <= budget)).toSorted((a, b) => b.gain - a.gain).slice(0, 6),
      ...out.filter(plan => plan.kamas !== null && (budget === null || plan.kamas <= budget)).toSorted((a, b) => valueForMoney(b) - valueForMoney(a)).slice(0, 4),
      ...out.toSorted((a, b) => b.gain - a.gain).slice(0, 2),
    ];
    beam = [...new Set(beam)];
    for (let depth = 0; depth < 7 && beam.length > 0; depth++) {
      const nextBeam: Upgrade[] = [];
      for (const current of beam) {
        for (const [slot, cands] of slotEntries) {
          if (current.changedSlots.includes(slot)) continue;
          for (const cand of cands) {
            if (budget !== null && current.kamas !== null && cand.kamas !== null && current.kamas + cand.kamas > budget * 1.25) continue;
            const merged = { ...current.pieces, [slot]: cand.to };
            const placed = [...current.changedSlots.filter(s => current.pieces[s] !== undefined), slot];
            const plan = evaluatePieces(merged, current.slot, placed);
            if (plan && plan.gain > current.gain && record(plan)) nextBeam.push(plan);
          }
        }
      }
      if (!nextBeam.length) break;
      const affordableNext = nextBeam.filter(plan => plan.kamas !== null && (budget === null || plan.kamas <= budget));
      beam = [...new Set([
        ...affordableNext.toSorted((a, b) => b.gain - a.gain).slice(0, 6),
        ...affordableNext.toSorted((a, b) => valueForMoney(b) - valueForMoney(a)).slice(0, 3),
        ...nextBeam.toSorted((a, b) => b.gain - a.gain).slice(0, 2),
      ])];
      yield;
    }
    return out;
  }
  // The best change per piece first, so one slot does not fill the whole list.
  out.sort((a, b) => b.gain - a.gain);
  const perSlot = new Map<string, number>();
  return out.filter(change => {
    const key = `${change.slot}-${Boolean(change.companion)}`;
    const seen = perSlot.get(key) ?? 0;
    perSlot.set(key, seen + 1);
    return seen < 3;
  }).slice(0, limit);
}

export function shortlistUpgrades(changes: Upgrade[], budget: number | null, byPrice: boolean, limit = 6): Upgrade[] {
  // «Cumple tal cual» ranks ahead of «Cumple tras preparar» within the same price tier.
  const order = [...changes].sort((a, b) =>
    Number(Boolean(a.preparation)) - Number(Boolean(b.preparation))
    || (byPrice ? valueForMoney(b) - valueForMoney(a) || b.gain - a.gain : b.gain - a.gain));
  const distinct = (ranked: Upgrade[]) => {
    const shapes = new Set<string>();
    return ranked.filter(change => {
      const shape = change.changedSlots.join(',');
      if (shapes.has(shape)) return false;
      shapes.add(shape);
      return true;
    });
  };
  const affordable = distinct(order.filter(change => change.kamas !== null && (budget === null || change.kamas <= budget)));
  const expensive = budget === null ? [] : distinct(order.filter(change => change.kamas !== null && change.kamas > budget));
  const unknown = distinct(order.filter(change => change.kamas === null));
  const preview = [...affordable.slice(0, limit - Number(expensive.length > 0) - Number(unknown.length > 0)), ...expensive.slice(0, 1), ...unknown.slice(0, 1)];
  for (const change of [...affordable, ...expensive, ...unknown]) {
    if (preview.length >= limit) break;
    if (!preview.includes(change)) preview.push(change);
  }
  return preview;
}

/** Gain per million kamas, for «mejor precio»: owned changes first, unpriced last. */
export function valueForMoney(change: Pick<Upgrade, 'gain' | 'kamas'>): number {
  if (change.kamas === 0) return Number.POSITIVE_INFINITY;
  if (change.kamas === null) return -1;
  return change.gain / (change.kamas / 1_000_000);
}
