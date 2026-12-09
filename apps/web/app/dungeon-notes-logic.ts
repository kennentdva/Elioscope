// «Lo que aprendiste aquí»: notes on a dungeon from the player's own Diario (their fights there),
// shown next to its wakfu.guide guide. Only what the log recorded: nothing invented.
import type { DungeonEntry } from './builder-data';

export type ChallengeNote = { name: string; failed: number; passed: number; brokenBy: string[] };
export type DungeonNotes = {
  runs: number;
  wins: number;
  losses: number;
  /** Fastest and usual victory, in minutes. */
  bestMin: number | null;
  usualMin: number | null;
  /** Stasis used most (only fights where it was known). */
  stasis: number | null;
  /** Challenges failed at least once, the most failed first. */
  challenges: ChallengeNote[];
  /** Consumables used most per fight. */
  consumed: { name: string; perFight: number }[];
  /** Monsters seen more in defeats than in victories: the ones that beat you. */
  dangerous: string[];
};

const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

export function dungeonNotes(entries: DungeonEntry[]): DungeonNotes | null {
  if (!entries.length) return null;
  const wins = entries.filter(entry => entry.outcome === 'victory');
  const losses = entries.filter(entry => entry.outcome === 'defeat');
  const winTimes = wins.map(entry => entry.duration_min).filter(min => min > 0);

  const stasisCount = new Map<number, number>();
  for (const entry of entries) {
    const stasis = entry.seen_stasis ?? (entry.stasis > 0 ? entry.stasis : undefined);
    if (stasis) stasisCount.set(stasis, (stasisCount.get(stasis) ?? 0) + 1);
  }
  const stasis = [...stasisCount.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? null;

  const challenges = new Map<string, ChallengeNote>();
  for (const entry of entries) {
    for (const challenge of entry.challenges ?? []) {
      const note = challenges.get(challenge.name) ?? { name: challenge.name, failed: 0, passed: 0, brokenBy: [] };
      if (challenge.passed) note.passed += 1;
      else {
        note.failed += 1;
        const by = [challenge.spell, challenge.turnOf && `turno de ${challenge.turnOf}`].filter(Boolean).join(', ');
        if (by && !note.brokenBy.includes(by)) note.brokenBy.push(by);
      }
      challenges.set(challenge.name, note);
    }
  }

  const used = new Map<string, number>();
  for (const entry of entries) {
    for (const item of entry.consumed ?? []) used.set(item.name, (used.get(item.name) ?? 0) + item.quantity);
  }

  // Share of fights where each monster appears, in defeats against victories.
  const share = (list: DungeonEntry[]) => {
    const seen = new Map<string, number>();
    for (const entry of list) for (const name of new Set((entry.enemies ?? []).map(enemy => enemy.name))) seen.set(name, (seen.get(name) ?? 0) + 1);
    return (name: string) => (list.length ? (seen.get(name) ?? 0) / list.length : 0);
  };
  const inLoss = share(losses);
  const inWin = share(wins);
  const lossNames = new Set(losses.flatMap(entry => (entry.enemies ?? []).map(enemy => enemy.name)));
  const dangerous = [...lossNames]
    .filter(name => inLoss(name) - inWin(name) >= 0.34)
    .sort((a, b) => inLoss(b) - inWin(b) - (inLoss(a) - inWin(a)) || a.localeCompare(b, 'es'))
    .slice(0, 3);

  return {
    runs: entries.length,
    wins: wins.length,
    losses: losses.length,
    bestMin: winTimes.length ? Math.min(...winTimes) : null,
    usualMin: median(winTimes),
    stasis,
    challenges: [...challenges.values()].filter(note => note.failed > 0)
      .sort((a, b) => b.failed - a.failed || a.name.localeCompare(b.name, 'es')).slice(0, 4),
    consumed: [...used.entries()].map(([name, total]) => ({ name, perFight: Math.round((total / entries.length) * 10) / 10 }))
      .sort((a, b) => b.perFight - a.perFight).slice(0, 3),
    dangerous,
  };
}
