import type { Characteristics } from './builder-data.ts';
import { characteristicBonus, clampPoints, type Points } from './characteristics-logic.ts';
import { baseCharacter, percentForFlat } from './set-forge-logic.ts';

export const elements = ['fire', 'water', 'earth', 'air'] as const;

export type CharacterSheet = {
  /** Every characteristic summed: base, aptitudes and pieces. */
  values: Record<string, number>;
  /** Mastery per element (fire, water, earth, air), random mastery included. */
  mastery: number[];
  /** Flat resistance per element, random resistance included. */
  resistance: number[];
  resistancePercent: number[];
};

/**
 * The character sheet as Wakfu shows it. Random masteries go to the player's chosen
 * elements (0 fire, 1 water, 2 earth, 3 air), or to the ones that already have the
 * most when none is chosen. Random resistances go to the weakest elements; a penalty
 * goes to the strongest, where it hurts least.
 */
export function characterSheet(
  pieces: (Characteristics | undefined)[], level: number, points: Points = {}, chosen: readonly number[] = [],
): CharacterSheet {
  const values: Record<string, number> = { ...baseCharacter(level, { ap: 0, mp: 0, critical: 0, resistance: 0 }) };
  for (const [key, value] of Object.entries(characteristicBonus(clampPoints(points, level)))) values[key] = (values[key] ?? 0) + value;
  const randomMastery: { value: number; elements: number }[] = [];
  const randomResistance: { value: number; elements: number }[] = [];
  for (const piece of pieces) {
    for (const [key, value] of Object.entries(piece ?? {})) {
      if (key === 'random_masteries') randomMastery.push(...value as typeof randomMastery);
      else if (key === 'random_resistances') randomResistance.push(...value as typeof randomResistance);
      else values[key] = (values[key] ?? 0) + (value as number);
    }
  }
  // % de PdV (Inteligencia) multiplies every flat HP: base, Fuerza and pieces.
  if (values.hp_percent) values.hp = Math.floor(values.hp * (1 + values.hp_percent / 100));
  const mastery = elements.map(e => (values.mastery_elemental ?? 0) + (values[`mastery_${e}`] ?? 0));
  for (const { value, elements: n } of randomMastery) {
    const pool = chosen.length ? chosen : [0, 1, 2, 3];
    [...pool].sort((a, b) => mastery[b] - mastery[a] || a - b).slice(0, n).forEach(e => { mastery[e] += value; });
    // Fewer chosen elements than the spread: the rest goes to the best of the others.
    if (chosen.length && chosen.length < n) {
      [0, 1, 2, 3].filter(e => !chosen.includes(e)).sort((a, b) => mastery[b] - mastery[a] || a - b)
        .slice(0, n - chosen.length).forEach(e => { mastery[e] += value; });
    }
  }
  const resistance = elements.map(e => (values.res_elemental ?? 0) + (values[`res_${e}`] ?? 0));
  for (const { value, elements: n } of randomResistance) {
    const order = [0, 1, 2, 3].sort((a, b) => (value < 0 ? resistance[b] - resistance[a] : resistance[a] - resistance[b]) || a - b);
    order.slice(0, n).forEach(e => { resistance[e] += value; });
  }
  return { values, mastery, resistance, resistancePercent: resistance.map(percentForFlat) };
}
