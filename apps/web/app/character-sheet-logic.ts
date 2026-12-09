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
  /** Where each flat characteristic comes from: character base, spent points, and gear (shards included). */
  sources: { base: Record<string, number>; points: Record<string, number>; gear: Record<string, number> };
  /** Effective HP like the game's formulas: HP over the weakest element's resistance and the block chance. */
  effectiveHp: number;
};

/** Same maths as `effective_hp` in the engine (formulas.rs): resistance capped at 90 %, a block takes 20 %. */
/**
 * «Dominio total» as builders show it (Zenith's «Maîtrise cumulée»): the best element plus the
 * secondary masteries a damage dealer stacks. Healing mastery stays apart.
 */
export function totalMastery(sheet: Pick<CharacterSheet, 'mastery' | 'values'>): number {
  const v = sheet.values;
  return Math.max(0, ...sheet.mastery) + (v.mastery_melee ?? 0) + (v.mastery_distance ?? 0) + (v.mastery_critical ?? 0)
    + (v.mastery_rear ?? 0) + (v.mastery_berserk ?? 0);
}

/** "+320", "−120" or "0": a piece can lower a mastery, and "+-120" read as a typo. */
export function signedAmount(value: number, format: (n: number) => string = String): string {
  if (value === 0) return '0';
  return value > 0 ? `+${format(value)}` : `−${format(-value)}`;
}

/** Where the total comes from, scenario by scenario: what a hit actually adds in each case. */
export function masteryScenarios(sheet: Pick<CharacterSheet, 'mastery' | 'values'>) {
  const v = sheet.values;
  const best = Math.max(0, ...sheet.mastery);
  const melee = v.mastery_melee ?? 0, distance = v.mastery_distance ?? 0;
  const critical = v.mastery_critical ?? 0, rear = v.mastery_rear ?? 0, berserk = v.mastery_berserk ?? 0;
  return [
    { key: 'element', label: 'Mejor elemento', icon: 'DMG_IN_PERCENT', add: best, total: best },
    { key: 'melee', label: 'Golpe en melé', icon: 'MELEE_DMG', add: melee, total: best + melee },
    { key: 'distance', label: 'Golpe a distancia', icon: 'RANGED_DMG', add: distance, total: best + distance },
    { key: 'critical', label: '+ si es crítico', icon: 'CRITICAL_BONUS', add: critical, total: best + Math.max(melee, distance) + critical },
    { key: 'rear', label: '+ por la espalda', icon: 'BACKSTAB_BONUS', add: rear, total: best + Math.max(melee, distance) + rear },
    { key: 'berserk', label: '+ con menos de 50 % PdV', icon: 'BERSERK_DMG', add: berserk, total: best + Math.max(melee, distance) + berserk },
  ];
}

export function effectiveHp(hp: number, resistancePercent: number, blockPercent: number): number {
  const taken = (100 - Math.min(resistancePercent, 90)) / 100;
  const blocked = 1 - 0.2 * (Math.min(Math.max(blockPercent, 0), 100) / 100);
  return Math.max(0, hp) / (taken * blocked);
}

/**
 * The character sheet as Wakfu shows it. Random masteries go to the player's chosen
 * elements (0 fire, 1 water, 2 earth, 3 air), or to the ones that already have the
 * most when none is chosen. Random resistances go to the weakest elements; a penalty
 * goes to the strongest, where it hurts least.
 */
export function characterSheet(
  pieces: (Characteristics | undefined)[], level: number, points: Points = {}, chosen: readonly number[] = [],
): CharacterSheet {
  const baseValues: Record<string, number> = { ...baseCharacter(level, { ap: 0, mp: 0, critical: 0, resistance: 0 }) };
  const pointValues = characteristicBonus(clampPoints(points, level));
  const gear: Record<string, number> = {};
  const values: Record<string, number> = { ...baseValues };
  for (const [key, value] of Object.entries(pointValues)) values[key] = (values[key] ?? 0) + value;
  const randomMastery: { value: number; elements: number }[] = [];
  const randomResistance: { value: number; elements: number }[] = [];
  for (const piece of pieces) {
    for (const [key, value] of Object.entries(piece ?? {})) {
      if (key === 'random_masteries') randomMastery.push(...value as typeof randomMastery);
      else if (key === 'random_resistances') randomResistance.push(...value as typeof randomResistance);
      else {
        values[key] = (values[key] ?? 0) + (value as number);
        gear[key] = (gear[key] ?? 0) + (value as number);
      }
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
  const resistancePercent = resistance.map(percentForFlat);
  return {
    values, mastery, resistance, resistancePercent,
    sources: { base: baseValues, points: pointValues, gear },
    effectiveHp: effectiveHp(values.hp ?? 0, Math.min(...resistancePercent), values.block ?? 0),
  };
}
