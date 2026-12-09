/**
 * Numbers behind two combat views:
 * - the «hechizo × turno» grid of one fighter: how much each spell hit in each turn, so the
 *   player sees in which turn a spell hit hardest (not only its total for the fight);
 * - the history of a character across the fights saved in the Diario (damage per fight and per turn).
 * Pure functions: no storage, no DOM.
 */
import type { DungeonEntry } from './builder-data.ts';
import type { NativeFighter } from './combat-native.ts';

export type SpellTurnRow = {
  name: string;
  icon: string | null;
  /** Damage of this spell in each turn of the fighter (same order as `fighter.turns`). */
  perTurn: number[];
  total: number;
  /** Index of the turn where it hit hardest, or -1 when it never did damage. */
  bestTurn: number;
};

export type SpellTurnMatrix = { turns: number; rows: SpellTurnRow[]; perTurnTotal: number[]; max: number };

/** Label of the row that gathers damage not tied to a cast (poisons, glyphs, passives). */
export const INDIRECT_ROW = 'Indirecto (efectos, venenos, glifos)';

export function spellTurnMatrix(fighter: Pick<NativeFighter, 'turns'>): SpellTurnMatrix {
  const turns = fighter.turns.length;
  const rows = new Map<string, SpellTurnRow>();
  const row = (name: string, icon: string | null) => {
    let found = rows.get(name);
    if (!found) {
      found = { name, icon, perTurn: Array(turns).fill(0), total: 0, bestTurn: -1 };
      rows.set(name, found);
    }
    if (!found.icon && icon) found.icon = icon;
    return found;
  };
  fighter.turns.forEach((turn, index) => {
    for (const cast of turn.spells) {
      const damage = cast.hits.reduce((sum, hit) => sum + hit.amount, 0);
      if (damage > 0) row(cast.name, cast.icon).perTurn[index] += damage;
    }
    const indirect = turn.others.reduce((sum, other) => sum + other.amount, 0);
    if (indirect > 0) row(INDIRECT_ROW, null).perTurn[index] += indirect;
  });
  let max = 0;
  const list = [...rows.values()].map(entry => {
    entry.total = entry.perTurn.reduce((sum, value) => sum + value, 0);
    let best = -1;
    entry.perTurn.forEach((value, index) => {
      if (value > 0 && (best < 0 || value > entry.perTurn[best])) best = index;
      max = Math.max(max, value);
    });
    entry.bestTurn = best;
    return entry;
  }).sort((a, b) => b.total - a.total);
  const perTurnTotal = Array.from({ length: turns }, (_, index) => list.reduce((sum, entry) => sum + entry.perTurn[index], 0));
  return { turns, rows: list, perTurnTotal, max };
}

export type HistoryPoint = {
  at: number;
  dungeon: string;
  victory: boolean;
  damage: number;
  /** Damage per turn of this character, when the Diario knows its turns. */
  perTurn: number | null;
  turns: number | null;
  healing: number;
};

/**
 * Characters that appear in the Diario as allies. First the ones with more fights whose turns are
 * known (usually the player: Elioscope times the turns it sees), then by fights.
 */
export function historyCharacters(journal: readonly DungeonEntry[]): { name: string; fights: number }[] {
  const count = new Map<string, { fights: number; timed: number }>();
  for (const entry of journal) for (const ally of entry.allies ?? []) {
    const seen = count.get(ally.name) ?? { fights: 0, timed: 0 };
    seen.fights++;
    if (ally.turnPace?.turns) seen.timed++;
    count.set(ally.name, seen);
  }
  return [...count]
    .sort(([an, a], [bn, b]) => b.timed - a.timed || b.fights - a.fights || an.localeCompare(bn))
    .map(([name, { fights }]) => ({ name, fights }));
}

/** One point per fight of `name`, oldest first; `since` limits it to recent fights. */
export function characterHistory(journal: readonly DungeonEntry[], name: string, since = 0): HistoryPoint[] {
  return journal
    .filter(entry => entry.occurred_at >= since)
    .flatMap(entry => {
      const ally = entry.allies?.find(other => other.name === name);
      if (!ally) return [];
      const turns = ally.turnPace?.turns && ally.turnPace.turns > 0 ? ally.turnPace.turns : null;
      return [{
        at: entry.occurred_at,
        dungeon: entry.dungeon,
        victory: entry.outcome === 'victory',
        damage: ally.damage,
        perTurn: turns ? Math.round(ally.damage / turns) : null,
        turns,
        healing: ally.healing,
      }];
    })
    .sort((a, b) => a.at - b.at);
}

/** Average of the last `size` values against the `size` before: the trend shown over the chart. */
export function trend(values: readonly number[], size = 5): { recent: number; before: number; change: number } | null {
  if (values.length < size * 2) return null;
  const avg = (list: readonly number[]) => list.reduce((sum, value) => sum + value, 0) / list.length;
  const recent = avg(values.slice(-size));
  const before = avg(values.slice(-size * 2, -size));
  return { recent, before, change: before > 0 ? (recent - before) / before : 0 };
}
