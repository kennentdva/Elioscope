import {
  slotNames,
  type Characteristics,
  type PieceEnchantment,
  type ShardSocket,
  type SocketColor,
  type SublimationItem,
} from './builder-data.ts';

export const socketColorNames: Record<SocketColor, string> = {
  1: 'Rojo',
  2: 'Verde',
  3: 'Azul',
  4: 'Blanco',
};

/** The 10 Wakfu equipment slots that can carry up to 4 shard sockets. */
export const socketableSlots = [9, 6, 11, 7, 10, 8, 5, 3, 4, 1] as const;
const socketableSet = new Set<number>(socketableSlots);

export function isSocketableSlot(slot: number, noShards?: boolean): boolean {
  return socketableSet.has(slot) && !noShards;
}

/** Minimum piece level required for shard levels 1..11 (`shardsParameters.shardLevelRequirement`). */
export const shardLevelRequirements = [0, 36, 51, 66, 81, 96, 126, 141, 171, 186, 216] as const;

/** Shards spent per upgrade step 1..11 (`shardsParameters.shardLevelingCurve`). */
export const shardLevelingCurve = [1, 2, 4, 8, 16, 32, 64, 192, 576, 2304, 9216] as const;

export type StatKey = keyof Omit<Characteristics, 'random_masteries' | 'random_resistances'>;

export type ShardDefinition = {
  id: number;
  key: StatKey;
  label: string;
  color: 1 | 2 | 3;
  /** `wakassets/characteristics/<icon>.png` */
  icon: string;
  /** Elioscope slot IDs where Wakfu doubles this shard's bonus (`doubleBonusPosition`). */
  doubleSlots: number[];
  /** Official 1.94.3.65 scaling factor (`'res'` for 2.5×L, or base k for [k×L, k×(-11+3L), k×2L]). */
  curve: 'res' | 1 | 1.5 | 2 | 3 | 4;
};

export const shardDefinitions: ShardDefinition[] = [
  // Rojo (1)
  { id: 27097, key: 'mastery_melee', label: 'Dominio de melé', color: 1, icon: 'MELEE_DMG', doubleSlots: [9, 7], curve: 1.5 },
  { id: 27098, key: 'mastery_distance', label: 'Dominio distancia', color: 1, icon: 'RANGED_DMG', doubleSlots: [8, 1], curve: 1.5 },
  { id: 27099, key: 'mastery_berserk', label: 'Dominio berserker', color: 1, icon: 'BERSERK_DMG', doubleSlots: [6, 7], curve: 1.5 },
  { id: 27107, key: 'res_earth', label: 'Resistencia a la tierra', color: 1, icon: 'RES_EARTH_PERCENT', doubleSlots: [10, 5], curve: 'res' },
  // Verde (2)
  { id: 27100, key: 'mastery_critical', label: 'Dominio crítico', color: 2, icon: 'CRITICAL_BONUS', doubleSlots: [11, 1], curve: 1.5 },
  { id: 27101, key: 'mastery_rear', label: 'Dominio espalda', color: 2, icon: 'BACKSTAB_BONUS', doubleSlots: [8, 5], curve: 1.5 },
  { id: 27103, key: 'dodge', label: 'Esquiva', color: 2, icon: 'DODGE', doubleSlots: [3, 4], curve: 3 },
  { id: 27104, key: 'initiative', label: 'Iniciativa', color: 2, icon: 'INIT', doubleSlots: [6, 7], curve: 2 },
  { id: 27105, key: 'res_fire', label: 'Resistencia al fuego', color: 2, icon: 'RES_FIRE_PERCENT', doubleSlots: [10, 8], curve: 'res' },
  // Azul (3)
  { id: 27094, key: 'mastery_elemental', label: 'Dominio elemental', color: 3, icon: 'DMG_IN_PERCENT', doubleSlots: [10, 7], curve: 1 },
  { id: 27110, key: 'mastery_heal', label: 'Dominio cura', color: 3, icon: 'HEAL_IN_PERCENT', doubleSlots: [11, 6], curve: 1.5 },
  { id: 27102, key: 'tackle', label: 'Placaje', color: 3, icon: 'TACKLE', doubleSlots: [3, 4], curve: 3 },
  { id: 27109, key: 'hp', label: 'Vida', color: 3, icon: 'HP', doubleSlots: [1, 9], curve: 4 },
  { id: 27106, key: 'res_water', label: 'Resistencia al agua', color: 3, icon: 'RES_WATER_PERCENT', doubleSlots: [11, 10], curve: 'res' },
  { id: 27108, key: 'res_air', label: 'Resistencia al aire', color: 3, icon: 'RES_AIR_PERCENT', doubleSlots: [10, 7], curve: 'res' },
];

const shardById = new Map(shardDefinitions.map(shard => [shard.id, shard]));

export function getShard(shardId: number | undefined): ShardDefinition | undefined {
  return shardId === undefined ? undefined : shardById.get(shardId);
}

/** Maximum shard level (1..11) allowed on an equipment piece of `pieceLevel`. */
export function maxShardLevel(pieceLevel: number): number {
  if (!Number.isFinite(pieceLevel) || pieceLevel <= 0) return 0;
  return shardLevelRequirements.filter(req => pieceLevel >= req).length;
}

/** Cumulative magic shards (esquirlas) needed from level 0 to `level`. */
export function shardCumulativeCost(level: number): number {
  const lv = Math.max(0, Math.min(shardLevelingCurve.length, Math.trunc(level)));
  let sum = 0;
  for (let i = 0; i < lv; i++) sum += shardLevelingCurve[i];
  return sum;
}

export function shardFitsSocket(shardId: number, socketColor: SocketColor): boolean {
  const shard = shardById.get(shardId);
  return Boolean(shard && (socketColor === 4 || shard.color === socketColor));
}

export function isDoubleShardSlot(shardId: number, slot: number): boolean {
  return Boolean(shardById.get(shardId)?.doubleSlots.includes(slot));
}

/** Shards that receive double value (×2) in `slot`, ordered by socket color (Red, Green, Blue). */
export function doubleShardsForSlot(slot: number): ShardDefinition[] {
  if (!isSocketableSlot(slot)) return [];
  return shardDefinitions.filter(shard => shard.doubleSlots.includes(slot));
}

/** Stat gain of one socket at `level` in `slot`, optionally clamped to `pieceLevel`. */
export function shardValue(shardId: number, level: number, slot: number, pieceLevel?: number): number {
  const shard = shardById.get(shardId);
  if (!shard || !Number.isFinite(level)) return 0;
  const cap = pieceLevel !== undefined ? maxShardLevel(pieceLevel) : 11;
  const lv = Math.max(0, Math.min(11, cap, Math.trunc(level)));
  if (lv <= 0) return 0;
  const base = shard.curve === 'res'
    ? Math.floor(2.5 * lv)
    : lv <= 5
      ? Math.floor(shard.curve * lv)
      : lv <= 9
        ? Math.floor(shard.curve * (-11 + 3 * lv))
        : Math.floor(shard.curve * (2 * lv));
  return shard.doubleSlots.includes(slot) ? base * 2 : base;
}

export function matchesSocketPattern(sockets: ShardSocket[], pattern: (1 | 2 | 3)[]): boolean {
  if (pattern.length !== 3 || sockets.length < 3) return false;
  for (let offset = 0; offset <= sockets.length - 3; offset++) {
    if (pattern.every((color, i) => sockets[offset + i].color === color || sockets[offset + i].color === 4)) {
      return true;
    }
  }
  return false;
}

export function compatibleSublimations(sockets: ShardSocket[], sublimations: SublimationItem[]): SublimationItem[] {
  if (sockets.length < 3) return [];
  return sublimations.filter(sub => !sub.epic && !sub.relic && matchesSocketPattern(sockets, sub.pattern));
}

export function compatibleSpecialSublimations(
  rarity: 'ordinary' | 'relic' | 'epic' | undefined,
  sublimations: SublimationItem[],
): SublimationItem[] {
  if (rarity === 'epic') return sublimations.filter(sub => sub.epic);
  if (rarity === 'relic') return sublimations.filter(sub => sub.relic);
  return [];
}

/** Characteristics contributed by the sockets of one equipped piece. */
export function enchantmentCharacteristics(
  slot: number,
  piece: { level: number; no_shards?: boolean } | undefined,
  enchantment: PieceEnchantment | undefined,
): Characteristics {
  if (!piece || !enchantment?.sockets?.length || !isSocketableSlot(slot, piece.no_shards)) return {};
  const out: Characteristics = {};
  for (const socket of enchantment.sockets.slice(0, 4)) {
    if (!socket.shard || !shardFitsSocket(socket.shard, socket.color)) continue;
    const shard = shardById.get(socket.shard)!;
    const amount = shardValue(shard.id, socket.level ?? maxShardLevel(piece.level), slot, piece.level);
    if (amount > 0) out[shard.key] = (out[shard.key] ?? 0) + amount;
  }
  return out;
}

export function setEnchantmentCharacteristics(
  equipped: Record<number, number>,
  enchantments: Record<number, PieceEnchantment> | undefined,
  itemOf: (id: number) => { level: number; no_shards?: boolean } | undefined,
): Characteristics[] {
  if (!enchantments) return [];
  const out: Characteristics[] = [];
  for (const [slotText, itemId] of Object.entries(equipped)) {
    const slot = Number(slotText);
    const chars = enchantmentCharacteristics(slot, itemOf(itemId), enchantments[slot]);
    if (Object.keys(chars).length > 0) out.push(chars);
  }
  return out;
}

/** Summarizes equipped shard stats into SetForge's 4 bonus numbers (mastery, average elemental res, HP, crit). */
export function enchantmentSummaryBonus(chars: Characteristics[]): { mastery: number; resistance: number; hp: number; critical: number } {
  let mastery = 0;
  let resFlat = 0;
  let hp = 0;
  let critical = 0;
  for (const entry of chars) {
    hp += entry.hp ?? 0;
    critical += entry.critical ?? 0;
    mastery += (entry.mastery_elemental ?? 0) + (entry.mastery_melee ?? 0) + (entry.mastery_distance ?? 0)
      + (entry.mastery_critical ?? 0) + (entry.mastery_rear ?? 0) + (entry.mastery_berserk ?? 0) + (entry.mastery_heal ?? 0);
    resFlat += (entry.res_elemental ?? 0) * 4 + (entry.res_fire ?? 0) + (entry.res_water ?? 0) + (entry.res_earth ?? 0) + (entry.res_air ?? 0);
  }
  return { mastery, resistance: Math.floor(resFlat / 4), hp, critical };
}

function elementList(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list = [...new Set(raw.filter((e): e is number => e === 0 || e === 1 || e === 2 || e === 3))].sort();
  return list.length ? list : undefined;
}

const elementKeys = ['fire', 'water', 'earth', 'air'] as const;

/**
 * A piece's characteristics with «Dominio/Resistencia de N elementos» put on the elements the
 * player chose in the game. A spread with a different number of chosen elements stays random
 * (the sheet then guesses, as before).
 */
export type UsualElements = { mastery: number[]; resistance: number[] };

/**
 * The elements the player picks most on «de N elementos» pieces, most used first. Like the
 * game, which offers your last choice, a piece not marked yet is predicted with these.
 */
export function usualElements(enchantments: Record<number, PieceEnchantment> | undefined): UsualElements {
  const rank = (lists: (number[] | undefined)[]) => {
    const count = new Map<number, number>();
    for (const list of lists) for (const element of list ?? []) count.set(element, (count.get(element) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([element]) => element);
  };
  const all = Object.values(enchantments ?? {});
  return { mastery: rank(all.map(entry => entry.masteryElements)), resistance: rank(all.map(entry => entry.resistanceElements)) };
}

/** The elements of a spread: the ones marked, else the usual ones if there are enough. */
export function chosenElements(marked: number[] | undefined, usual: number[] | undefined, count: number): { elements?: number[]; predicted: boolean } {
  if (marked?.length === count) return { elements: marked, predicted: false };
  if (!marked?.length && usual && usual.length >= count) return { elements: usual.slice(0, count).sort(), predicted: true };
  return { predicted: false };
}

export function resolveRandomElements(characteristics: Characteristics | undefined, enchantment: PieceEnchantment | undefined, usual?: UsualElements): Characteristics | undefined {
  if (!characteristics || (!enchantment?.masteryElements && !enchantment?.resistanceElements && !usual?.mastery.length && !usual?.resistance.length)) return characteristics;
  const out: Characteristics = { ...characteristics };
  const settle = (spreads: { value: number; elements: number }[] | undefined, marked: number[] | undefined, prefix: 'mastery' | 'res') => {
    const left: { value: number; elements: number }[] = [];
    for (const spread of spreads ?? []) {
      const chosen = chosenElements(marked, prefix === 'mastery' ? usual?.mastery : usual?.resistance, spread.elements).elements;
      if (!chosen) { left.push(spread); continue; }
      for (const element of chosen) {
        const key = `${prefix}_${elementKeys[element]}` as keyof Characteristics;
        (out as Record<string, unknown>)[key] = ((out[key] as number | undefined) ?? 0) + spread.value;
      }
    }
    return left;
  };
  const masteries = settle(characteristics.random_masteries, enchantment?.masteryElements, 'mastery');
  const resistances = settle(characteristics.random_resistances, enchantment?.resistanceElements, 'res');
  if (masteries.length) out.random_masteries = masteries; else delete out.random_masteries;
  if (resistances.length) out.random_resistances = resistances; else delete out.random_resistances;
  return out;
}

export function normalizeEnchantments(raw: unknown): Record<number, PieceEnchantment> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<number, PieceEnchantment> = {};
  for (const [slotKey, value] of Object.entries(raw as Record<string, unknown>)) {
    const slot = Number(slotKey);
    if (String(slot) !== slotKey || !Object.hasOwn(slotNames, slot) || !value || typeof value !== 'object') continue;
    const entry = value as Record<string, unknown>;
    const sockets: ShardSocket[] = Array.isArray(entry.sockets)
      ? entry.sockets.slice(0, 4).flatMap(rawSocket => {
        if (!rawSocket || typeof rawSocket !== 'object') return [];
        const s = rawSocket as Record<string, unknown>;
        const color = s.color;
        if (color !== 1 && color !== 2 && color !== 3 && color !== 4) return [];
        const shard = typeof s.shard === 'number' && Number.isInteger(s.shard) && shardFitsSocket(s.shard, color) ? s.shard : undefined;
        const level = typeof s.level === 'number' && Number.isInteger(s.level) ? Math.max(1, Math.min(11, s.level)) : undefined;
        return [{ color, ...(shard ? { shard, ...(level ? { level } : {}) } : {}) }];
      })
      : [];
    const sublimation = typeof entry.sublimation === 'number' && Number.isSafeInteger(entry.sublimation) && entry.sublimation > 0
      ? entry.sublimation
      : undefined;
    const specialSublimation = typeof entry.specialSublimation === 'number' && Number.isSafeInteger(entry.specialSublimation) && entry.specialSublimation > 0
      ? entry.specialSublimation
      : undefined;
    const masteryElements = elementList(entry.masteryElements);
    const resistanceElements = elementList(entry.resistanceElements);
    if (sockets.length || sublimation || specialSublimation || masteryElements || resistanceElements) {
      out[slot] = {
        sockets,
        ...(sublimation ? { sublimation } : {}),
        ...(specialSublimation ? { specialSublimation } : {}),
        ...(masteryElements ? { masteryElements } : {}),
        ...(resistanceElements ? { resistanceElements } : {}),
      };
    }
  }
  return out;
}

/** Validates active sublimations across the equipped set (pattern order, rarity, 2-scroll limit and stack cap). */
export function enchantmentWarnings(
  equipped: Record<number, number>,
  enchantments: Record<number, PieceEnchantment> | undefined,
  sublimations: SublimationItem[],
  itemOf: (id: number) => { level: number; name?: string; rarity?: 'ordinary' | 'relic' | 'epic'; no_shards?: boolean } | undefined,
): string[] {
  if (!enchantments) return [];
  const subById = new Map(sublimations.map(sub => [sub.id, sub]));
  const warnings: string[] = [];
  const stateTotals = new Map<number, { name: string; total: number; max: number; copies: Map<number, { name: string; count: number }> }>();
  let epicCount = 0;
  let relicCount = 0;

  for (const [slotText, itemId] of Object.entries(equipped)) {
    const slot = Number(slotText);
    const enc = enchantments[slot];
    if (!enc) continue;
    const item = itemOf(itemId);
    const slotLabel = slotNames[slot] ?? `Ranura ${slot}`;

    if (enc.sublimation) {
      const sub = subById.get(enc.sublimation);
      if (sub) {
        if (!isSocketableSlot(slot, item?.no_shards) || !matchesSocketPattern(enc.sockets, sub.pattern)) {
          const needed = sub.pattern.map(c => socketColorNames[c]).join(' · ');
          warnings.push(`${slotLabel}: «${sub.name}» pide el patrón de colores ${needed}.`);
        }
        const key = sub.state_id ?? sub.id;
        const baseName = sub.name.replace(/\s+(?:I|II|III)$/, '');
        const acc = stateTotals.get(key) ?? { name: baseName, total: 0, max: sub.max_stack ?? 6, copies: new Map() };
        acc.total += sub.level;
        if (sub.max_stack !== undefined) acc.max = Math.min(acc.max, sub.max_stack);
        const copy = acc.copies.get(sub.id) ?? { name: sub.name, count: 0 };
        copy.count += 1;
        acc.copies.set(sub.id, copy);
        stateTotals.set(key, acc);
      }
    }

    if (enc.specialSublimation) {
      const sub = subById.get(enc.specialSublimation);
      if (sub?.epic) {
        epicCount += 1;
        if (item?.rarity !== 'epic') warnings.push(`${slotLabel}: «${sub.name}» solo se puede engarzar en una pieza épica.`);
      } else if (sub?.relic) {
        relicCount += 1;
        if (item?.rarity !== 'relic') warnings.push(`${slotLabel}: «${sub.name}» solo se puede engarzar en una reliquia.`);
      }
    }
  }

  for (const acc of stateTotals.values()) {
    if (acc.total > acc.max) {
      warnings.push(`Sublimación «${acc.name}»: acumula nivel ${acc.total} y su máximo en Wakfu es ${acc.max}.`);
    }
    for (const copy of acc.copies.values()) {
      if (copy.count > 2) {
        warnings.push(`Sublimación «${copy.name}»: equipada en ${copy.count} piezas (máximo 2 pergaminos iguales).`);
      }
    }
  }
  if (epicCount > 1) warnings.push(`Llevas ${epicCount} sublimaciones épicas (máximo 1 por conjunto).`);
  if (relicCount > 1) warnings.push(`Llevas ${relicCount} sublimaciones reliquia (máximo 1 por conjunto).`);
  return warnings;
}

export function countEnchantedSlots(
  equipped: Record<number, number>,
  enchantments: Record<number, PieceEnchantment> | undefined,
): number {
  if (!enchantments) return 0;
  return Object.keys(equipped).filter(slot => {
    const enc = enchantments[Number(slot)];
    return Boolean(enc && (enc.sockets.some(s => s.shard) || enc.sublimation || enc.specialSublimation));
  }).length;
}

export type ShardFocus = 'mastery_melee' | 'mastery_distance' | 'mastery_heal' | 'hp';
export type ShardPlanSlot = { slot: number; shardId: number; key: string; perSocket: number; doubled: boolean };

/**
 * The usual shard plan: in every piece the rune that Wakfu doubles there and the build wants
 * (main mastery first, then the extras), otherwise the resistance doubled there, so the four
 * elements end up balanced. Four sockets per piece, at the best shard level for `level`.
 */
export function planShards(level: number, focus: ShardFocus, extras: string[] = []): { slots: ShardPlanSlot[]; totals: Record<string, number> } {
  const wanted = [focus, ...extras.filter(key => key !== focus)];
  const resistances = ['res_fire', 'res_water', 'res_earth', 'res_air'];
  const byKey = new Map<string, ShardDefinition>(shardDefinitions.map(shard => [shard.key, shard]));
  const totals: Record<string, number> = {};
  const slots: ShardPlanSlot[] = [];
  const resCount: Record<string, number> = {};
  // First the wanted runes where they are doubled; the free pieces take resistances afterwards.
  const chosen = new Map<number, ShardDefinition | undefined>(
    socketableSlots.map(slot => [slot, wanted.map(key => byKey.get(key)).find(def => def?.doubleSlots.includes(slot))]));
  const free = socketableSlots.filter(slot => !chosen.get(slot));
  // Pieces with fewer doubled resistances choose first, so a rare element is not taken by a common one.
  const resHere = (slot: number) => resistances.map(key => byKey.get(key)!).filter(def => def.doubleSlots.includes(slot));
  const freeLeft = (def: ShardDefinition, done: Set<number>) => def.doubleSlots.filter(other => free.includes(other as never) && !done.has(other)).length;
  const done = new Set<number>();
  for (const slot of [...free].sort((a, b) => resHere(a).length - resHere(b).length)) {
    done.add(slot);
    const options = resHere(slot).sort((a, b) => (resCount[a.key] ?? 0) - (resCount[b.key] ?? 0) || freeLeft(a, done) - freeLeft(b, done));
    const pick = options[0] ?? byKey.get(focus);
    if (pick && resistances.includes(pick.key)) resCount[pick.key] = (resCount[pick.key] ?? 0) + 1;
    chosen.set(slot, pick);
  }
  for (const slot of socketableSlots) {
    const shard = chosen.get(slot);
    if (!shard) continue;
    const perSocket = shardValue(shard.id, maxShardLevel(level), slot);
    slots.push({ slot, shardId: shard.id, key: shard.key, perSocket, doubled: shard.doubleSlots.includes(slot) });
    totals[shard.key] = (totals[shard.key] ?? 0) + perSocket * 4;
  }
  return { slots, totals };
}
