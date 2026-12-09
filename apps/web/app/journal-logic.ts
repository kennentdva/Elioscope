import type { BreakEntry, ConsumedItem, DevotionEntry, DungeonEntry, JournalLearning, TurnPace } from './builder-data.ts';
import type { NativeBreak, NativeFight } from './combat-native.ts';
import { normalizeItemKey } from './combat-native.ts';

/**
 * Wakfu's dungeon badge (read on screen) decides what is a dungeon run. Fights saved
 * before the badge was read, or when it couldn't be read, fall back to time: fights
 * closer than SALIDA_GAP_MS belong to the same salida.
 */
export const SALIDA_GAP_MS = 5 * 60 * 1000;
/** Rooms of one dungeon run: at most this long between one fight and the next. */
export const DUNGEON_GAP_MS = 30 * 60 * 1000;

export const emptyLearning = (): JournalLearning => ({ enemies: {}, stasis: {} });

export function fightKey(fight: Pick<NativeFight, 'wakfuFightId' | 'startedAt'>) {
  return `${fight.wakfuFightId ?? 'local'}:${fight.startedAt}`;
}

/** A finished fight worth keeping: it ended and something happened in it. */
export function isJournalable(fight: NativeFight) {
  if (fight.live || !fight.endedAt) return false;
  return fight.totalDamage > 0 || (fight.observedDamage ?? 0) > 0 || fight.durationSec >= 20
    || fight.loot.length > 0 || Boolean(fight.consumed?.length || fight.devotionPoints);
}

function fightEnemies(fight: NativeFight) {
  if (fight.enemies.length > 0) {
    return fight.enemies.map(enemy => ({ name: enemy.name, count: enemy.count, icon: enemy.icon ?? null }));
  }
  const counts = new Map<string, number>();
  for (const name of fight.foes) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count, icon: null }));
}

/** The dungeon most of these monsters were named after, if any is known. */
export function suggestDungeon(enemyNames: string[], learning: JournalLearning) {
  const votes = new Map<string, number>();
  for (const name of new Set(enemyNames)) {
    const dungeon = learning.enemies[name];
    if (dungeon) votes.set(dungeon, (votes.get(dungeon) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestVotes = 0;
  for (const [dungeon, count] of votes) {
    if (count > bestVotes) {
      best = dungeon;
      bestVotes = count;
    }
  }
  return best;
}

/** Share of a fight's monsters that must belong to a learned dungeon to call it that dungeon. */
const ROSTER_SHARE = 0.6;
const MAX_ROSTER = 40;

/** The dungeon whose learned monsters make up most of this fight, if any. */
export function matchRoster(enemyNames: string[], rosters: JournalLearning['rosters']): string | null {
  const names = [...new Set(enemyNames)];
  if (!rosters || names.length === 0) return null;
  let best: string | null = null;
  let bestShare = 0;
  for (const [dungeon, roster] of Object.entries(rosters)) {
    const known = new Set(roster);
    const share = names.filter(name => known.has(name)).length / names.length;
    if (share >= ROSTER_SHARE && share > bestShare) {
      best = dungeon;
      bestShare = share;
    }
  }
  return best;
}

/**
 * Learns each dungeon's monsters from the fights that dropped its chest and the rooms claimed
 * for it. Returns the same object when there is nothing new.
 */
export function learnRosters(journal: DungeonEntry[], learning: JournalLearning | undefined): JournalLearning | undefined {
  const rosters: Record<string, string[]> = { ...(learning?.rosters ?? {}) };
  let changed = false;
  for (const entry of journal) {
    if (entry.source !== 'auto' || !entry.seen_chest || !entry.dungeon) continue;
    const roster = new Set(rosters[entry.dungeon] ?? []);
    const before = roster.size;
    for (const enemy of entry.enemies ?? []) roster.add(enemy.name);
    if (roster.size !== before) {
      rosters[entry.dungeon] = [...roster].slice(-MAX_ROSTER);
      changed = true;
    }
  }
  if (!changed) return learning;
  return { ...(learning ?? emptyLearning()), rosters };
}

/**
 * The entry for a finished fight. It takes the name of the salida it continues
 * (the previous fight ended less than SALIDA_GAP_MS before) or the dungeon its
 * monsters were learned in.
 */
export function entryFromFight(
  fight: NativeFight,
  previous: DungeonEntry | undefined,
  learning: JournalLearning,
  id: string = crypto.randomUUID(),
): DungeonEntry {
  const enemies = fightEnemies(fight);
  const badge = badgeOf(fight);
  const draft = { occurred_at: fight.startedAt, in_dungeon: badge.in_dungeon, seen_stasis: badge.seen_stasis, enemies, outcome: fight.victory ? 'victory' : 'defeat' } as DungeonEntry;
  const continues = previous?.source === 'auto' && previous.ended_at !== undefined
    && fight.startedAt >= previous.occurred_at
    && sameRun([previous], previous.ended_at, draft);
  // The dungeon chest in the loot names it; it wins over anything guessed. Without a chest
  // (per-account limit), monsters learned from an earlier chest still name it.
  const byRoster = fight.dungeon?.name ? null : matchRoster(enemies.map(enemy => enemy.name), learning.rosters);
  const dungeon = fight.dungeon?.name
    ? fight.dungeon.name
    : byRoster
    ? byRoster
    : continues && previous.dungeon
    ? previous.dungeon
    : badge.in_dungeon === false ? '' : suggestDungeon(enemies.map(enemy => enemy.name), learning) ?? '';
  const stasis = badge.seen_stasis
    ?? (continues && previous.dungeon ? previous.stasis : (dungeon && learning.stasis[dungeon]) || 1);
  const allies = fight.fighters
    .filter(fighter => fighter.isAlly)
    .map(fighter => ({
      name: fighter.name,
      damage: fighter.damage,
      healing: fighter.healing,
      classIcon: fighter.classIcon ?? null,
      xp: fighter.xp ?? 0,
      levelsGained: fighter.levelsGained ?? 0,
      level: fighter.level ?? null,
      xpToNext: fighter.xpToNext ?? null,
      kills: fighter.kills ?? 0,
      ...(fighter.turnPace ? { turnPace: fighter.turnPace } : {}),
    }))
    .sort((a, b) => b.damage - a.damage);
  return {
    id,
    source: 'auto',
    fight_key: fightKey(fight),
    occurred_at: fight.startedAt,
    ended_at: fight.endedAt ?? fight.startedAt + fight.durationSec * 1000,
    dungeon,
    stasis,
    duration_min: Math.max(0, Math.round(fight.durationSec / 60)),
    outcome: fight.victory ? 'victory' : 'defeat',
    kamas_loot: Math.max(0, fight.kamas || 0),
    notes: '',
    enemies,
    allies,
    loot: fight.loot.map(item => ({ name: item.name, quantity: item.quantity, icon: item.icon ?? null })),
    ...(fight.consumed?.length ? { consumed: fight.consumed } : {}),
    ...(fight.party?.length ? { party: fight.party } : {}),
    ...(fight.devotionPoints ? { devotionPoints: fight.devotionPoints } : {}),
    challenges: fight.challenges,
    xp: fight.totalXp ?? 0,
    total_damage: fight.totalDamage,
    kills: fight.kills ?? 0,
    breach: Boolean(fight.isBreach),
    ...(badge.in_dungeon === undefined ? {} : { in_dungeon: badge.in_dungeon }),
    ...(badge.seen_stasis === undefined ? {} : { seen_stasis: badge.seen_stasis }),
    ...(fight.dungeon?.name ? { seen_chest: true } : {}),
    ...(byRoster ? { roster_match: true, in_dungeon: true } : {}),
  };
}

/** Rooms before a boss are claimed for its dungeon only when they follow each other this closely. */
const ROOM_GAP_MS = 10 * 60 * 1000;
const MAX_ROOMS_BEFORE_BOSS = 6;

/**
 * The screen badge can miss a dungeon (it read "outside" during a Riktus de Élite run).
 * The boss chest cannot, so the rooms right before it become that dungeon too: consecutive
 * victories, close in time, not named after another dungeon and not another boss.
 */
export function claimRoomsForChests(journal: DungeonEntry[]): DungeonEntry[] {
  const autos = journal.filter(entry => entry.source === 'auto').sort((a, b) => a.occurred_at - b.occurred_at);
  const claims = new Map<string, string>();
  autos.forEach((boss, index) => {
    if (!(boss.seen_chest || boss.roster_match) || !boss.dungeon) return;
    let later = boss;
    for (let i = index - 1; i >= 0 && index - i <= MAX_ROOMS_BEFORE_BOSS; i--) {
      const room = autos[i];
      const gap = later.occurred_at - (room.ended_at ?? room.occurred_at);
      if (gap > ROOM_GAP_MS || room.outcome === 'defeat' || room.seen_chest || (room.roster_match && room.dungeon !== boss.dungeon)) break;
      if (room.dungeon && room.dungeon !== boss.dungeon) break;
      if (room.in_dungeon !== true || room.dungeon !== boss.dungeon) claims.set(room.id, boss.dungeon);
      later = room;
    }
  });
  if (claims.size === 0) return journal;
  return journal.map(entry => {
    const name = claims.get(entry.id);
    return name ? { ...entry, in_dungeon: true, dungeon: name } : entry;
  });
}

function badgeOf(fight: NativeFight): { in_dungeon?: boolean; seen_stasis?: number } {
  if (!fight.dungeon) return {};
  const stasis = fight.dungeon.inDungeon && fight.dungeon.stasis ? fight.dungeon.stasis : undefined;
  return { in_dungeon: fight.dungeon.inDungeon, seen_stasis: stasis };
}

function enemyOverlap(a: DungeonEntry, b: DungeonEntry) {
  const left = new Set((a.enemies ?? []).map(enemy => enemy.name));
  const right = new Set((b.enemies ?? []).map(enemy => enemy.name));
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const name of left) if (right.has(name)) shared += 1;
  return shared / Math.min(left.size, right.size);
}

/**
 * Whether `next` is another room of the run made of `run` (ended at `runEnd`).
 * With the badge: both inside a dungeon, same stasis, the run wasn't lost and the
 * room's monsters aren't a room already fought (that is the next run). Without it:
 * just a short pause.
 */
export function sameRun(run: DungeonEntry[], runEnd: number, next: DungeonEntry) {
  const first = run[0];
  const last = run[run.length - 1];
  const gap = next.occurred_at - runEnd;
  if (first.in_dungeon === false || next.in_dungeon === false) return false;
  if (first.in_dungeon === true && next.in_dungeon === true) {
    if (gap > DUNGEON_GAP_MS) return false;
    const runStasis = run.find(entry => entry.seen_stasis)?.seen_stasis;
    if (runStasis && next.seen_stasis && runStasis !== next.seen_stasis) return false;
    if (last.outcome === 'defeat') return false;
    if (run.some(entry => enemyOverlap(entry, next) >= 0.6)) return false;
    return true;
  }
  if (first.in_dungeon !== next.in_dungeon) return false;
  return gap <= SALIDA_GAP_MS;
}

/**
 * Adds the finished fights the journal doesn't have yet, oldest first, and marks
 * saved fights whose dungeon badge was read after they were saved.
 * Returns the same array when nothing changed.
 */
export function appendFights(journal: DungeonEntry[], fights: NativeFight[], learning: JournalLearning | undefined) {
  const result = appendFightsUnclaimed(journal, fights, learning);
  const claimed = claimRoomsForChests(result);
  return claimed === result ? result : claimed;
}

function appendFightsUnclaimed(journal: DungeonEntry[], fights: NativeFight[], learning: JournalLearning | undefined) {
  let next = patchFightEntries(journal, fights);
  const known = new Set([...next.map(entry => entry.fight_key).filter(Boolean), ...(learning?.ignored ?? [])]);
  const fresh = fights
    .filter(fight => isJournalable(fight) && !known.has(fightKey(fight)))
    .sort((a, b) => a.startedAt - b.startedAt);
  if (fresh.length === 0) return next;
  const learned = learning ?? emptyLearning();
  const added: DungeonEntry[] = [];
  for (const fight of fresh) {
    const autos = [...added, ...next].filter(entry => entry.source === 'auto' && entry.occurred_at <= fight.startedAt);
    const previous = autos.sort((a, b) => b.occurred_at - a.occurred_at)[0];
    added.push(entryFromFight(fight, previous, learned));
    known.add(fightKey(fight));
  }
  next = [...added.reverse(), ...next];
  return next;
}

/** True when a fight has news for the journal: not saved yet, or a badge it lacks. */
export function journalNeeds(journal: DungeonEntry[], fights: NativeFight[], learning: JournalLearning | undefined) {
  return appendFights(journal, fights, learning) !== journal;
}

function patchFightEntries(journal: DungeonEntry[], fights: NativeFight[]) {
  const byKey = new Map(fights.filter(fight => !fight.live).map(fight => [fightKey(fight), fight]));
  if (byKey.size === 0) return journal;
  let changed = false;
  const next = journal.map(entry => {
    const fight = entry.fight_key ? byKey.get(entry.fight_key) : undefined;
    if (!fight) return entry;
    let patched = entry;
    if (fight.consumed?.length && JSON.stringify(entry.consumed) !== JSON.stringify(fight.consumed)) {
      patched = { ...patched, consumed: fight.consumed };
    }
    if (fight.devotionPoints && entry.devotionPoints !== fight.devotionPoints) {
      patched = { ...patched, devotionPoints: fight.devotionPoints };
    }
    const loot = fight.loot.map(item => ({ name: item.name, quantity: item.quantity, icon: item.icon ?? null }));
    if (JSON.stringify(entry.loot ?? []) !== JSON.stringify(loot)) {
      patched = { ...patched, loot };
    }
    if (entry.kamas_loot !== fight.kamas) {
      patched = { ...patched, kamas_loot: fight.kamas };
    }
    // The chest arrives a moment after the fight ends, once the entry already exists.
    const chestName = fight.dungeon?.name;
    if (chestName && (!entry.dungeon || !entry.seen_chest)) {
      patched = { ...patched, dungeon: chestName, seen_chest: true };
    }
    const badge = fight.dungeon ? badgeOf(fight) : undefined;
    if (!badge) {
      changed ||= patched !== entry;
      return patched;
    }
    // A dungeon seen once stays a dungeon; the stasis is filled in the first time it is read.
    const inDungeon = entry.in_dungeon === true || badge.in_dungeon === true;
    const seen = entry.seen_stasis ?? badge.seen_stasis;
    if (entry.in_dungeon === inDungeon && entry.seen_stasis === seen) {
      changed ||= patched !== entry;
      return patched;
    }
    changed = true;
    patched = { ...patched, in_dungeon: inDungeon };
    if (seen !== undefined) {
      patched.seen_stasis = seen;
      if (entry.seen_stasis === undefined) patched.stasis = seen;
    }
    if (!inDungeon) patched.dungeon = entry.dungeon;
    return patched;
  });
  return changed ? next : journal;
}

export type SalidaAlly = {
  name: string;
  damage: number;
  healing: number;
  classIcon: string | null;
  xp: number;
  levelsGained: number;
  /** Level at the end of the salida, if the log ever said it (level-ups). */
  level: number | null;
  /** XP still missing for the next level at the end of the salida. */
  xpToNext: number | null;
  turnPace?: TurnPace;
};

export function formatTurnPace(pace?: TurnPace | null): string {
  if (!pace?.turns) return 'Sin tiempo registrado';
  const average = (pace.seconds / pace.turns).toLocaleString('es', { maximumFractionDigits: 1 });
  return `${average} s/turno`;
}

export type Salida = {
  id: string;
  entries: DungeonEntry[];
  manual: boolean;
  /** Badge seen (true), not in a dungeon (false), unknown (null: older fights). */
  inDungeon: boolean | null;
  /** The stasis came from the badge on screen. */
  stasisSeen: boolean;
  name: string;
  stasis: number;
  start: number;
  end: number;
  durationMin: number;
  fights: number;
  victory: boolean;
  xp: number;
  kamas: number;
  damage: number;
  enemies: { name: string; count: number; icon: string | null }[];
  allies: SalidaAlly[];
  /** Enemies the team killed. */
  kills: number;
  loot: { name: string; quantity: number; icon: string | null }[];
  consumed: ConsumedItem[];
  party: string[];
  devotionPoints: number;
  challenges: { passed: number; total: number };
};

function summarize(entries: DungeonEntry[], manual: boolean): Salida {
  const sorted = [...entries].sort((a, b) => a.occurred_at - b.occurred_at);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const end = last.ended_at ?? last.occurred_at + last.duration_min * 60_000;
  const named = sorted.find(entry => entry.dungeon)?.dungeon ?? '';
  const enemies = new Map<string, { name: string; count: number; icon: string | null }>();
  const allies = new Map<string, SalidaAlly>();
  const loot = new Map<string, { name: string; quantity: number; icon: string | null }>();
  const consumed = new Map<string, ConsumedItem>();
  let passed = 0;
  let total = 0;
  for (const entry of sorted) {
    for (const enemy of entry.enemies ?? []) {
      const seen = enemies.get(enemy.name);
      if (seen) seen.count += enemy.count;
      else enemies.set(enemy.name, { name: enemy.name, count: enemy.count, icon: enemy.icon ?? null });
    }
    for (const ally of entry.allies ?? []) {
      const seen = allies.get(ally.name) ?? { name: ally.name, damage: 0, healing: 0, classIcon: ally.classIcon ?? null, xp: 0, levelsGained: 0, level: null, xpToNext: null };
      seen.damage += ally.damage;
      seen.healing += ally.healing;
      seen.xp += ally.xp ?? 0;
      seen.levelsGained += ally.levelsGained ?? 0;
      if (ally.level) seen.level = ally.level;
      else if (seen.level && ally.levelsGained) seen.level += ally.levelsGained;
      if (ally.xpToNext != null) seen.xpToNext = ally.xpToNext;
      if (ally.turnPace) {
        seen.turnPace = {
          seconds: (seen.turnPace?.seconds ?? 0) + ally.turnPace.seconds,
          turns: (seen.turnPace?.turns ?? 0) + ally.turnPace.turns,
        };
      }
      allies.set(ally.name, seen);
    }
    for (const item of entry.loot ?? []) {
      const seen = loot.get(item.name);
      if (seen) seen.quantity += item.quantity;
      else loot.set(item.name, { name: item.name, quantity: item.quantity, icon: item.icon ?? null });
    }
    for (const item of entry.consumed ?? []) {
      const seen = consumed.get(item.name);
      if (seen) {
        seen.quantity += item.quantity;
        seen.uses += item.uses;
      } else {
        consumed.set(item.name, { ...item, icon: item.icon ?? null });
      }
    }
    for (const challenge of entry.challenges ?? []) {
      total += 1;
      if (challenge.passed) passed += 1;
    }
  }
  return {
    id: first.id,
    entries: sorted,
    manual,
    inDungeon: manual ? null : sorted.some(entry => entry.in_dungeon === true) ? true : sorted.every(entry => entry.in_dungeon === false) ? false : null,
    stasisSeen: sorted.some(entry => entry.seen_stasis !== undefined),
    name: named,
    stasis: sorted.find(entry => entry.seen_stasis)?.seen_stasis ?? sorted.find(entry => entry.dungeon)?.stasis ?? first.stasis,
    start: first.occurred_at,
    end,
    durationMin: manual ? first.duration_min : Math.max(1, Math.round((end - first.occurred_at) / 60_000)),
    fights: sorted.length,
    victory: last.outcome === 'victory',
    xp: sorted.reduce((sum, entry) => sum + (entry.xp ?? 0), 0),
    kamas: sorted.reduce((sum, entry) => sum + entry.kamas_loot, 0),
    damage: sorted.reduce((sum, entry) => sum + (entry.total_damage ?? 0), 0),
    enemies: [...enemies.values()].sort((a, b) => b.count - a.count),
    allies: [...allies.values()].sort((a, b) => b.damage - a.damage),
    kills: sorted.reduce((sum, entry) => sum + (entry.kills ?? 0), 0),
    loot: [...loot.values()].sort((a, b) => b.quantity - a.quantity),
    consumed: [...consumed.values()].sort((a, b) => b.quantity - a.quantity || b.uses - a.uses),
    party: [...new Set(sorted.flatMap(entry => entry.party ?? []))],
    devotionPoints: sorted.reduce((sum, entry) => sum + (entry.devotionPoints ?? 0), 0),
    challenges: { passed, total },
  };
}

/** Estimate the observed gains and losses only when the required prices exist. */
export function estimateSalidaNetKamas(salida: Salida, prices: ReadonlyMap<string, number>): number | null {
  const losses = salida.consumed.filter(item => item.quantity > 0);
  if (losses.length === 0 || losses.length !== salida.consumed.length) return null;
  let net = salida.kamas;
  for (const [items, sign] of [[salida.loot, 1], [losses, -1]] as const) {
    for (const item of items) {
      const price = prices.get(normalizeItemKey(item.name));
      if (price == null || !Number.isSafeInteger(price) || price <= 0
          || !Number.isSafeInteger(item.quantity) || item.quantity <= 0) return null;
      const value = item.quantity * price;
      if (!Number.isSafeInteger(value)) return null;
      net += sign * value;
    }
  }
  return Number.isSafeInteger(net) ? net : null;
}

/** Groups the journal into salidas, newest first. Manual entries stand alone. */
export function groupSalidas(journal: DungeonEntry[]): Salida[] {
  const salidas: Salida[] = [];
  const autos = journal.filter(entry => entry.source === 'auto').sort((a, b) => a.occurred_at - b.occurred_at);
  let current: DungeonEntry[] = [];
  let currentEnd = 0;
  for (const entry of autos) {
    const sameName = current.length === 0 || !entry.dungeon || !current[0].dungeon || entry.dungeon === current[0].dungeon;
    if (current.length > 0 && sameName && sameRun(current, currentEnd, entry)) {
      current.push(entry);
    } else {
      if (current.length > 0) salidas.push(summarize(current, false));
      current = [entry];
      currentEnd = 0;
    }
    currentEnd = Math.max(currentEnd, entry.ended_at ?? entry.occurred_at);
  }
  if (current.length > 0) salidas.push(summarize(current, false));
  for (const entry of journal) {
    if (entry.source !== 'auto') salidas.push(summarize([entry], true));
  }
  return salidas.sort((a, b) => b.start - a.start);
}

/**
 * When a challenge broke. Wakfu only writes "No se ha superado el reto X" without a name,
 * so this is the turn and the last spell at that moment: usually the culprit, not always
 * (a reto can also break at the start of a turn or on an enemy's turn).
 */
export function challengeMoment(challenge: { name: string; passed: boolean; turnOf?: string | null; spell?: string | null; allyTurn?: boolean }) {
  if (challenge.passed || !challenge.turnOf) return null;
  const who = challenge.allyTurn ? `en el turno de ${challenge.turnOf}` : `en el turno del enemigo ${challenge.turnOf}`;
  return `Se rompió ${who}${challenge.spell ? `, tras lanzar ${challenge.spell}` : ''}. Wakfu no dice el nombre: es el momento en que falló.`;
}

/** The player says a character's level at a moment (the end of a salida). */
export function tellLevel(learning: JournalLearning | undefined, name: string, level: number, at: number): JournalLearning {
  return {
    enemies: { ...(learning?.enemies ?? {}) },
    stasis: { ...(learning?.stasis ?? {}) },
    ignored: learning?.ignored ?? [],
    levels: { ...(learning?.levels ?? {}), [name]: { level: Math.min(300, Math.max(1, Math.round(level))), at } },
  };
}

/** Names a salida: all its fights take the name and stasis, and its monsters are learned. */
export function nameSalida(
  journal: DungeonEntry[],
  learning: JournalLearning | undefined,
  entryIds: string[],
  name: string,
  stasis: number,
) {
  const dungeon = name.trim().slice(0, 80);
  const level = Math.min(10, Math.max(1, Math.round(stasis) || 1));
  const ids = new Set(entryIds);
  // The player's stasis wins over a badge read (the OCR can misread the digit).
  const next = journal.map(entry => (ids.has(entry.id)
    ? { ...entry, dungeon, stasis: level, ...(entry.seen_stasis !== undefined ? { seen_stasis: level } : {}) }
    : entry));
  const learned: JournalLearning = {
    enemies: { ...(learning?.enemies ?? {}) },
    stasis: { ...(learning?.stasis ?? {}) },
    ignored: learning?.ignored ?? [],
    ...(learning?.levels ? { levels: { ...learning.levels } } : {}),
  };
  if (dungeon) {
    for (const entry of next) {
      if (!ids.has(entry.id)) continue;
      for (const enemy of entry.enemies ?? []) learned.enemies[enemy.name] = dungeon;
    }
    learned.stasis[dungeon] = level;
  }
  return { journal: next, learning: learned };
}

export type DungeonStats = {
  name: string;
  runs: number;
  wins: number;
  bestMin: number | null;
  avgMin: number;
  xpPerHour: number;
  kamasPerHour: number;
  lastAt: number;
  stasis: number;
  loot: { name: string; quantity: number; icon: string | null }[];
};

/** One row per named dungeon, most played first. */
export function dungeonStats(salidas: Salida[]): DungeonStats[] {
  const byName = new Map<string, Salida[]>();
  for (const salida of salidas) {
    if (!salida.name) continue;
    const list = byName.get(salida.name) ?? [];
    list.push(salida);
    byName.set(salida.name, list);
  }
  return [...byName].map(([name, runs]) => {
    const minutes = runs.reduce((sum, run) => sum + run.durationMin, 0);
    const hours = minutes / 60;
    const wins = runs.filter(run => run.victory);
    const loot = new Map<string, { name: string; quantity: number; icon: string | null }>();
    for (const run of runs) {
      for (const item of run.loot) {
        const seen = loot.get(item.name);
        if (seen) seen.quantity += item.quantity;
        else loot.set(item.name, { ...item });
      }
    }
    return {
      name,
      runs: runs.length,
      wins: wins.length,
      bestMin: wins.length > 0 ? Math.min(...wins.map(run => run.durationMin)) : null,
      avgMin: Math.round(minutes / runs.length),
      xpPerHour: hours > 0 ? Math.round(runs.reduce((sum, run) => sum + run.xp, 0) / hours) : 0,
      kamasPerHour: hours > 0 ? Math.round(runs.reduce((sum, run) => sum + run.kamas, 0) / hours) : 0,
      lastAt: Math.max(...runs.map(run => run.start)),
      stasis: runs[0].stasis,
      loot: [...loot.values()].sort((a, b) => b.quantity - a.quantity),
    };
  }).sort((a, b) => b.runs - a.runs || b.lastAt - a.lastAt);
}

/** Removes every fight of a salida and remembers them so they aren't saved again. */
export function deleteSalida(journal: DungeonEntry[], learning: JournalLearning | undefined, entryIds: string[]) {
  const ids = new Set(entryIds);
  const keys = journal.filter(entry => ids.has(entry.id) && entry.fight_key).map(entry => entry.fight_key as string);
  return {
    journal: journal.filter(entry => !ids.has(entry.id)),
    learning: {
      enemies: { ...(learning?.enemies ?? {}) },
      stasis: { ...(learning?.stasis ?? {}) },
      ignored: [...(learning?.ignored ?? []), ...keys].slice(-3000),
      ...(learning?.levels ? { levels: { ...learning.levels } } : {}),
    },
  };
}

/**
 * Level of each character as of `until`: the log only states it on a level-up
 * ("total: N"); later level-ups add to the last known one.
 */
export function knownLevels(journal: DungeonEntry[], until = Infinity, told?: JournalLearning['levels']) {
  const levels = new Map<string, number>();
  const pending = new Map(Object.entries(told ?? {}).filter(([, value]) => value.at <= until));
  const ordered = journal.filter(entry => entry.source === 'auto' && entry.occurred_at <= until)
    .sort((a, b) => a.occurred_at - b.occurred_at);
  const applyTold = (before: number) => {
    for (const [name, value] of pending) {
      if (value.at <= before) {
        levels.set(name, value.level);
        pending.delete(name);
      }
    }
  };
  for (const entry of ordered) {
    applyTold(entry.occurred_at);
    for (const ally of entry.allies ?? []) {
      if (ally.level) levels.set(ally.name, ally.level);
      else if (ally.levelsGained && levels.has(ally.name)) levels.set(ally.name, (levels.get(ally.name) ?? 0) + ally.levelsGained);
    }
  }
  applyTold(until);
  return levels;
}

export type LevelForecast = { enemies: number; salidas: number };

/** Roughly how many enemies (and salidas like this one) are left for the next level. */
export function levelForecast(ally: SalidaAlly, teamKills: number): LevelForecast | null {
  if (!ally.xpToNext || ally.xp <= 0) return null;
  const perKill = teamKills > 0 ? ally.xp / teamKills : 0;
  return {
    enemies: perKill > 0 ? Math.ceil(ally.xpToNext / perKill) : 0,
    salidas: Math.ceil(ally.xpToNext / ally.xp),
  };
}

const breakKey = (item: NativeBreak) => `${item.at}:${item.objects}`;

export function appendDevotion(saved: DevotionEntry[] | undefined, live?: DevotionEntry[], ignored?: string[]): DevotionEntry[] {
  const previous = saved ?? [];
  if (!live?.length) return previous;
  const known = new Set([...previous.map(entry => entry.key), ...(ignored ?? [])]);
  const fresh = live.filter(entry => {
    if (known.has(entry.key)) return false;
    known.add(entry.key);
    return true;
  });
  return fresh.length ? [...fresh, ...previous].sort((a, b) => b.at - a.at).slice(0, 3000) : previous;
}

/** Adds the breaks the journal doesn't have yet, newest first. Same array when nothing is new. */
export function appendBreaks(saved: BreakEntry[] | undefined, live: NativeBreak[] | undefined): BreakEntry[] | undefined {
  if (!live || live.length === 0) return saved;
  const known = new Set((saved ?? []).map(entry => entry.key));
  const fresh = live.filter(item => !known.has(breakKey(item)) && item.items.length + item.objects > 0);
  if (fresh.length === 0) return saved;
  const added = fresh.map(item => ({
    key: breakKey(item),
    at: item.at,
    objects: item.objects,
    items: item.items.map(i => ({ name: i.name, quantity: i.quantity, icon: i.icon ?? null })),
  }));
  return [...added, ...(saved ?? [])].sort((a, b) => b.at - a.at).slice(0, 3000);
}

export type BreakSession = {
  start: number;
  end: number;
  objects: number;
  breaks: number;
  items: { name: string; quantity: number; icon: string | null }[];
};

/** Breaks closer than 5 minutes form one session, newest first. */
export function breakSessions(breaks: BreakEntry[] | undefined, from = -Infinity, to = Infinity): BreakSession[] {
  const list = (breaks ?? []).filter(entry => entry.at >= from && entry.at <= to).sort((a, b) => a.at - b.at);
  const sessions: BreakSession[] = [];
  for (const entry of list) {
    let last = sessions[sessions.length - 1];
    if (!last || entry.at - last.end > SALIDA_GAP_MS) {
      last = { start: entry.at, end: entry.at, objects: 0, breaks: 0, items: [] };
      sessions.push(last);
    }
    last.end = entry.at;
    last.objects += entry.objects;
    last.breaks += 1;
    for (const item of entry.items) {
      const seen = last.items.find(i => i.name === item.name);
      if (seen) seen.quantity += item.quantity;
      else last.items.push({ name: item.name, quantity: item.quantity, icon: item.icon ?? null });
    }
  }
  for (const session of sessions) session.items.sort((a, b) => b.quantity - a.quantity);
  return sessions.reverse();
}

export type HistoryRange = { from: number; to: number };

/** Journal periods offered when clearing, like a browser's history. */
export function historyRanges(now: number) {
  const hour = 3_600_000;
  const day = 24 * hour;
  return [
    { id: 'hour', label: 'Última hora', range: { from: now - hour, to: now } },
    { id: 'day', label: 'Últimas 24 horas', range: { from: now - day, to: now } },
    { id: 'week', label: 'Últimos 7 días', range: { from: now - 7 * day, to: now } },
    { id: 'month', label: 'Últimas 4 semanas', range: { from: now - 28 * day, to: now } },
    { id: 'older1', label: 'Más de 1 mes', range: { from: 0, to: now - 30 * day } },
    { id: 'older3', label: 'Más de 3 meses', range: { from: 0, to: now - 90 * day } },
    { id: 'older6', label: 'Más de 6 meses', range: { from: 0, to: now - 180 * day } },
    { id: 'all', label: 'Desde siempre', range: { from: 0, to: now } },
  ];
}

/**
 * Removes the automatic salidas (and/or breaks) of a period. Their fights are
 * remembered as ignored so the live list doesn't save them again. Manual
 * entries are kept: they were typed by hand.
 */
export function clearHistory(
  journal: DungeonEntry[],
  learning: JournalLearning | undefined,
  breaks: BreakEntry[] | undefined,
  range: HistoryRange,
  what: { salidas: boolean; breaks: boolean; devotion?: boolean },
  devotion?: DevotionEntry[],
) {
  const inRange = (at: number) => at >= range.from && at <= range.to;
  const removed = what.salidas ? journal.filter(entry => entry.source === 'auto' && inRange(entry.occurred_at)) : [];
  const ids = removed.map(entry => entry.id);
  const cleared = ids.length > 0 ? deleteSalida(journal, learning, ids) : { journal, learning: learning ?? emptyLearning() };
  const keptBreaks = what.breaks ? (breaks ?? []).filter(entry => !inRange(entry.at)) : breaks;
  const removedDevotion = what.devotion ? (devotion ?? []).filter(entry => inRange(entry.at)) : [];
  const keptDevotion = removedDevotion.length ? devotion?.filter(entry => !inRange(entry.at)) : devotion;
  return {
    journal: cleared.journal,
    learning: removedDevotion.length
      ? { ...cleared.learning, ignored: [...new Set([...(cleared.learning.ignored ?? []), ...removedDevotion.map(entry => entry.key)])].slice(-3000) }
      : cleared.learning,
    breaks: keptBreaks,
    removedFights: removed.length,
    removedBreaks: (breaks?.length ?? 0) - (keptBreaks?.length ?? 0),
    devotion: keptDevotion,
    removedDevotion: removedDevotion.length,
  };
}

/**
 * XP a character at level L needs for the next level, as the log counts it
 * ("Próximo nivel en" right after reaching L). Community table (methodwakfu.com),
 * checked against real level-ups in the logs: levels 111-175 match to ±1 XP.
 */
export const MEASURED_LEVEL_XP: Record<number, number> = {
  2: 101,
  3: 360,
  4: 763,
  5: 1313,
  6: 2008,
  7: 2860,
  8: 3880,
  9: 5077,
  10: 6461,
  11: 8057,
  12: 9881,
  13: 11951,
  14: 14290,
  15: 16930,
  16: 19889,
  17: 23222,
  18: 26942,
  19: 31101,
  20: 35733,
  21: 40888,
  22: 46628,
  23: 52996,
  24: 60038,
  25: 67850,
  26: 76471,
  27: 85983,
  28: 96453,
  29: 107986,
  30: 120658,
  31: 134551,
  32: 149763,
  33: 166416,
  34: 184601,
  35: 204430,
  36: 226037,
  37: 249544,
  38: 275093,
  39: 302798,
  40: 332810,
  41: 365308,
  42: 400434,
  43: 438340,
  44: 479217,
  45: 523246,
  46: 570611,
  47: 621501,
  48: 676113,
  49: 734691,
  50: 797420,
  51: 864535,
  52: 936254,
  53: 1012869,
  54: 1094590,
  55: 1181674,
  56: 1274413,
  57: 1373054,
  58: 1476428,
  59: 1547374,
  60: 1621303,
  61: 1698410,
  62: 1778762,
  63: 1862535,
  64: 1949827,
  65: 2040821,
  66: 2135621,
  67: 2234415,
  68: 2337343,
  69: 2444573,
  70: 2556308,
  71: 2672665,
  72: 2793884,
  73: 2920120,
  74: 3051622,
  75: 3188522,
  76: 3331108,
  77: 3479583,
  78: 3634151,
  79: 3795087,
  80: 3962606,
  81: 4137023,
  82: 4318532,
  83: 4507493,
  84: 4704142,
  85: 4908820,
  86: 5121806,
  87: 5343455,
  88: 5574092,
  89: 5814050,
  90: 6063739,
  91: 6323468,
  92: 6593700,
  93: 6874830,
  94: 7167263,
  95: 7471410,
  96: 7787804,
  97: 8116873,
  98: 8459091,
  99: 8926525,
  100: 9836979,
  101: 10806456,
  102: 11837844,
  103: 12934201,
  104: 14098667,
  105: 15334675,
  106: 16645636,
  107: 18035273,
  108: 19507469,
  109: 21066134,
  110: 22715598,
  111: 24460160,
  112: 26304500,
  113: 28253333,
  114: 30311703,
  115: 32484938,
  116: 34778394,
  117: 37197889,
  118: 39749368,
  119: 42439090,
  120: 45273639,
  121: 48259741,
  122: 51404564,
  123: 54715429,
  124: 58200356,
  125: 61867084,
  126: 65724312,
  127: 69780812,
  128: 74045777,
  129: 78528714,
  130: 83239707,
  131: 88189185,
  132: 93388199,
  133: 98847893,
  134: 104580196,
  135: 110597434,
  136: 116912634,
  137: 123539252,
  138: 130491170,
  139: 137783035,
  140: 145430287,
  141: 153448520,
  142: 161854497,
  143: 170665506,
  144: 179899369,
  145: 189574999,
  146: 199711889,
  147: 210330502,
  148: 221452115,
  149: 233098639,
  150: 245293438,
  151: 258060164,
  152: 271423986,
  153: 285411238,
  154: 300048811,
  155: 315365022,
  156: 331389447,
  157: 348152737,
  158: 365687104,
  159: 384025439,
  160: 403202496,
  161: 423254727,
  162: 444219606,
  163: 466136134,
  164: 489045135,
  165: 512989323,
  166: 538012575,
  167: 564161268,
  168: 591483031,
  169: 620027847,
  170: 649847583,
  171: 678853762,
  172: 716246219,
  173: 755463959,
  174: 796589397,
  175: 839708459,
  176: 884910697,
  177: 932289080,
  178: 981941048,
  179: 1033968031,
  180: 1088476225,
  181: 1145575081,
  182: 1205379743,
  183: 1268010593,
  184: 1333591637,
  185: 1402253085,
  186: 1474131231,
  187: 1549366401,
  188: 1628106827,
  189: 1710505086,
  190: 1796721311,
  191: 1886922264,
  192: 1981281125,
  193: 2079978900,
  194: 2183204258,
  195: 2291152484,
  196: 2404028651,
  197: 2522045341,
  198: 2645424159,
  199: 2774396458,
  200: 2909202263,
  201: 3063832942,
  202: 3221515620,
  203: 3386607973,
  204: 3559437230,
  205: 3740344318,
  206: 3929684781,
  207: 4127827685,
  208: 4335160170,
  209: 4552082772,
  210: 4779015664,
  211: 5016393862,
  212: 5264673142,
  213: 5524326224,
  214: 5795847800,
  215: 6079750588,
  216: 6376571105,
  217: 6686866844,
  218: 7011218665,
  219: 7350232105,
  220: 7704536847,
  221: 8074789940,
  222: 8461674033,
  223: 8865901994,
  224: 9288215174,
  225: 9729384181,
  226: 10190214440,
  227: 10671541745,
  228: 11174237210,
  229: 11699208293,
  230: 12247400547,
};

/** Level sizes: the table plus every clean level-up seen in the journal (beyond 230, or if Ankama changes it). */
export function levelSizes(journal: DungeonEntry[]) {
  const sizes = new Map<number, number>(Object.entries(MEASURED_LEVEL_XP).map(([level, xp]) => [Number(level), xp]));
  const last = new Map<string, number>();
  const ordered = journal.filter(entry => entry.source === 'auto').sort((a, b) => a.occurred_at - b.occurred_at);
  for (const entry of ordered) {
    for (const ally of entry.allies ?? []) {
      const before = last.get(ally.name);
      if (ally.levelsGained === 1 && ally.level && before !== undefined && ally.xpToNext != null && ally.xp != null) {
        const overflow = ally.xp - before;
        if (overflow >= 0) sizes.set(ally.level, overflow + ally.xpToNext);
      }
      if (ally.xpToNext != null) last.set(ally.name, ally.xpToNext);
    }
  }
  return sizes;
}

/** Share of the current level already done, when the level and its size are known. */
export function levelProgress(level: number | null, xpToNext: number | null, sizes: Map<number, number>) {
  if (!level || xpToNext == null) return null;
  const size = sizes.get(level);
  if (!size || xpToNext > size) return null;
  return { size, done: (size - xpToNext) / size };
}

export type LootKind = 'token' | 'shard' | 'chest';

/**
 * Loot whose icon Ankama does not publish (tokens, the shards from breaking items, dungeon
 * chests): the kind picks a generic icon instead of an empty initial.
 */
export function lootKind(name: string): LootKind | null {
  const text = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  if (/^(ficha|fichas|jeton|token)\b/.test(text)) return 'token';
  if (/^(cofre de la mazmorra|coffre du donjon)\b|dungeon chest$/.test(text)) return 'chest';
  if (/^(esquirlas?|eclats?|shards?)$/.test(text)) return 'shard';
  return null;
}
