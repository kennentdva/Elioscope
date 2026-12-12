/**
 * Baraja › «Mi turno»: the expected damage of a whole turn (several spells, each cast a few
 * times) with the build's sheet. Elioscope has no spell damage table: the base damage and the
 * AP cost are what the player typed (or the reader read) for each spell. The hit of one cast
 * comes from the engine's damage formula, passed in so this stays a plain calculation.
 */

export type TurnCast = {
  spell: number;
  name: string;
  /** AP cost of one cast; null when not known yet. */
  ap: number | null;
  /** Times cast this turn (0 leaves it out). */
  casts: number;
  /** Damage of one cast, normal and critical; null without a base damage. */
  normal: number | null;
  critical: number | null;
};

export type TurnResult = {
  ap: number;
  /** AP the turn needs beyond what the build has (0 when it fits). */
  overBudget: number;
  /** Average over critical chance: (1 − c)·normal + c·critical per cast. */
  expected: number;
  /** Every cast without a critical, and every cast critical: the turn's floor and ceiling. */
  floor: number;
  ceiling: number;
  /** Spells cast this turn whose base damage or AP cost is still unknown. */
  missing: string[];
};

export function turnResult(casts: TurnCast[], apBudget: number, criticalPercent: number): TurnResult {
  const chance = Math.min(1, Math.max(0, criticalPercent / 100));
  let ap = 0;
  let expected = 0;
  let floor = 0;
  let ceiling = 0;
  const missing: string[] = [];
  for (const cast of casts) {
    const times = Math.max(0, Math.floor(cast.casts));
    if (!times) continue;
    if (cast.ap === null || cast.normal === null || cast.critical === null) {
      missing.push(cast.name);
      if (cast.ap !== null) ap += cast.ap * times;
      continue;
    }
    ap += cast.ap * times;
    expected += times * ((1 - chance) * cast.normal + chance * cast.critical);
    floor += times * cast.normal;
    ceiling += times * cast.critical;
  }
  return {
    ap,
    overBudget: Math.max(0, ap - Math.max(0, apBudget)),
    expected: Math.round(expected),
    floor: Math.round(floor),
    ceiling: Math.round(ceiling),
    missing,
  };
}

type FightTurns = { fighters: { name: string; isAlly: boolean; local: boolean; turns: { spells: { name: string }[] }[] }[] };

/**
 * How many times this character usually casts each deck spell in a turn, from the fights the
 * desktop saved: the average over turns where it cast something (dead or passed turns would pull
 * it to zero), rounded. With a name, that character's fights; without one, the player's own (local).
 * Matched by spell name, as the log gives it.
 */
export function typicalCasts(fights: readonly FightTurns[], spellNames: readonly string[], character: string | undefined): { turns: number; casts: Record<string, number> } {
  const wanted = new Set(spellNames);
  const who = character?.trim().toLowerCase();
  const counts = new Map<string, number>();
  let turns = 0;
  for (const fight of fights) for (const fighter of fight.fighters) {
    if (!fighter.isAlly || (who ? fighter.name.toLowerCase() !== who : !fighter.local)) continue;
    for (const turn of fighter.turns) {
      if (!turn.spells.length) continue;
      turns++;
      for (const { name } of turn.spells) if (wanted.has(name)) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  const casts: Record<string, number> = {};
  if (turns) for (const [name, count] of counts) {
    const average = Math.round(count / turns);
    if (average > 0) casts[name] = average;
  }
  return { turns, casts };
}
