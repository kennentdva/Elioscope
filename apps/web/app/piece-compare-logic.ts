import type { Characteristics } from './builder-data.ts';
import { totalMastery, type CharacterSheet } from './character-sheet-logic.ts';

export type SumMasteryKey =
  | 'elemental'
  | 'melee'
  | 'distance'
  | 'critical'
  | 'rear'
  | 'berserk'
  | 'heal';

export const SUM_MASTERY_OPTIONS: readonly [key: SumMasteryKey, label: string, icon: string][] = [
  ['elemental', 'Elemental', 'DMG_IN_PERCENT'],
  ['melee', 'Melé', 'MELEE_DMG'],
  ['distance', 'Distancia', 'RANGED_DMG'],
  ['critical', 'Crítico', 'CRITICAL_BONUS'],
  ['rear', 'Espalda', 'BACKSTAB_BONUS'],
  ['berserk', 'Berserker', 'BERSERK_DMG'],
  ['heal', 'Cura', 'HEAL_IN_PERCENT'],
];

/**
 * Sums the selected mastery categories on a piece.
 * For `elemental`, counts flat elemental mastery + variable-element masteries (`random_masteries`)
 * + the strongest single-element mastery (fire/water/earth/air) so pieces like
 * "100 melee + 100 elemental" cleanly evaluate to 200.
 */
export function combinedMasterySum(
  characteristics: Characteristics | undefined,
  keys: readonly SumMasteryKey[],
): number {
  if (!characteristics || keys.length === 0) return 0;
  let total = 0;
  for (const key of keys) {
    if (key === 'elemental') {
      const flat = characteristics.mastery_elemental ?? 0;
      const random = (characteristics.random_masteries ?? []).reduce((s, r) => s + r.value, 0);
      const bestSingle = Math.max(
        0,
        characteristics.mastery_fire ?? 0,
        characteristics.mastery_water ?? 0,
        characteristics.mastery_earth ?? 0,
        characteristics.mastery_air ?? 0,
      );
      total += flat + random + bestSingle;
    } else if (key === 'melee') {
      total += characteristics.mastery_melee ?? 0;
    } else if (key === 'distance') {
      total += characteristics.mastery_distance ?? 0;
    } else if (key === 'critical') {
      total += characteristics.mastery_critical ?? 0;
    } else if (key === 'rear') {
      total += characteristics.mastery_rear ?? 0;
    } else if (key === 'berserk') {
      total += characteristics.mastery_berserk ?? 0;
    } else if (key === 'heal') {
      total += characteristics.mastery_heal ?? 0;
    }
  }
  return total;
}

export interface PieceMasterySummary {
  total: number;
  parts: string[];
}

/**
 * Infers which masteries a build actively stacks from its current character sheet,
 * so "Según mi build" can pre-fill "Sumar y ordenar" in one click.
 */
export function inferBuildMasteries(sheet: CharacterSheet): SumMasteryKey[] {
  const out: SumMasteryKey[] = ['elemental'];
  const v = sheet.values;
  const melee = v.mastery_melee ?? 0;
  const distance = v.mastery_distance ?? 0;
  // Keep both melee and distance when a class converts/plays hybrid (e.g. Tymador),
  // otherwise pick the dominant one if it has a meaningful value.
  if (melee >= 40 && distance >= 40 && Math.min(melee, distance) >= Math.max(melee, distance) * 0.45) {
    out.push('melee', 'distance');
  } else if (melee > distance && melee >= 40) {
    out.push('melee');
  } else if (distance > melee && distance >= 40) {
    out.push('distance');
  }
  const extras: [SumMasteryKey, number][] = [
    ['critical', v.mastery_critical ?? 0],
    ['rear', v.mastery_rear ?? 0],
    ['berserk', v.mastery_berserk ?? 0],
    ['heal', v.mastery_heal ?? 0],
  ];
  for (const [key, val] of extras) {
    if (val >= 60) out.push(key);
  }
  return out;
}

/** Total positive offensive mastery on a piece (elemental + random + best mono + melee/dist/crit/rear/berserk). */
export function pieceOffensiveMastery(characteristics: Characteristics | undefined): number {
  if (!characteristics) return 0;
  let total = combinedMasterySum(characteristics, ['elemental']);
  const keys: (keyof Characteristics)[] = [
    'mastery_melee',
    'mastery_distance',
    'mastery_critical',
    'mastery_rear',
    'mastery_berserk',
  ];
  for (const key of keys) {
    const v = characteristics[key];
    if (typeof v === 'number' && v > 0) total += v;
  }
  return total;
}

/**
 * Total offensive mastery on a single piece: best elemental (elemental + random + strongest mono)
 * plus every positive secondary mastery (melee, distance, critical, rear, berserk).
 * Returns null when the piece has fewer than 2 mastery sources or no positive mastery.
 */
export function pieceMasteryTotal(characteristics: Characteristics | undefined): PieceMasterySummary | null {
  if (!characteristics) return null;
  const parts: string[] = [];
  let total = 0;
  const elem = combinedMasterySum(characteristics, ['elemental']);
  if (elem > 0) {
    total += elem;
    parts.push(`${elem} elem.`);
  }
  const secondary: [keyof Characteristics, string][] = [
    ['mastery_melee', 'melé'],
    ['mastery_distance', 'dist.'],
    ['mastery_critical', 'crít.'],
    ['mastery_rear', 'esp.'],
    ['mastery_berserk', 'bers.'],
  ];
  for (const [key, label] of secondary) {
    const v = characteristics[key];
    if (typeof v === 'number' && v > 0) {
      total += v;
      parts.push(`${v} ${label}`);
    }
  }
  if (parts.length < 2 || total <= 0) return null;
  return { total, parts };
}

export type PieceVerdictKind = 'better' | 'trade' | 'worse';

export interface PieceComparison {
  verdict: PieceVerdictKind;
  headline: string;
  reason: string;
  masteryLabel: string;
  diff: {
    mastery: number;
    ap: number;
    mp: number;
    range: number;
    wp: number;
    critical: number;
    minResPct: number;
    hp: number;
    ehp: number;
  };
}

/**
 * Compares equipping a candidate piece against the current sheet (with the worn piece in that slot)
 * and produces a plain-Spanish verdict considering combined mastery, core AP/MP/Range/WP,
 * minimum elemental resistance and effective HP.
 */
export function comparePieceAgainstCurrent(
  beforeSheet: CharacterSheet,
  afterSheet: CharacterSheet,
  candidateChars: Characteristics | undefined,
  wornChars: Characteristics | undefined,
  selectedMasteries: readonly SumMasteryKey[] = [],
): PieceComparison {
  const useCustomSum = selectedMasteries.length > 0;
  const mastery = useCustomSum
    ? combinedMasterySum(candidateChars, selectedMasteries) - combinedMasterySum(wornChars, selectedMasteries)
    : totalMastery(afterSheet) - totalMastery(beforeSheet);

  const ap = (afterSheet.values.ap ?? 0) - (beforeSheet.values.ap ?? 0);
  const mp = (afterSheet.values.mp ?? 0) - (beforeSheet.values.mp ?? 0);
  const range = (afterSheet.values.range ?? 0) - (beforeSheet.values.range ?? 0);
  const wp = (afterSheet.values.wp ?? 0) - (beforeSheet.values.wp ?? 0);
  const critical = (afterSheet.values.critical ?? 0) - (beforeSheet.values.critical ?? 0);
  const minResPct = Math.min(...afterSheet.resistancePercent) - Math.min(...beforeSheet.resistancePercent);
  const hp = (afterSheet.values.hp ?? 0) - (beforeSheet.values.hp ?? 0);
  const ehp = Math.round(afterSheet.effectiveHp - beforeSheet.effectiveHp);

  const diff = { mastery, ap, mp, range, wp, critical, minResPct, hp, ehp };
  const masteryLabel = useCustomSum
    ? `dominio (${selectedMasteries.map(k => SUM_MASTERY_OPTIONS.find(o => o[0] === k)?.[1] ?? k).join(' + ')})`
    : 'dominio total';

  const coreGains = ap > 0 || mp > 0 || range > 0 || wp > 0;
  const coreLosses = ap < 0 || mp < 0 || range < 0 || wp < 0;
  const statsGain = mastery > 0 || critical > 0 || minResPct > 0 || ehp > 0;
  const statsLoss = mastery < 0 || minResPct < -2 || ehp < -150;

  let verdict: PieceVerdictKind;
  let headline: string;
  let reason: string;

  if (!coreLosses && !statsLoss && (coreGains || statsGain)) {
    verdict = 'better';
    headline = 'Te compensa claramente';
    reason = mastery > 0
      ? `Sube ${mastery > 0 ? `+${mastery}` : mastery} de ${masteryLabel} sin perder PA, PM ni resistencias clave.`
      : 'Mejora tu ficha sin empeorar ninguna estadística clave.';
  } else if (coreLosses && mastery <= 0 && ehp <= 0) {
    verdict = 'worse';
    headline = 'No te compensa';
    reason = 'Pierdes PA/PM/alcance y tampoco ganas dominio ni aguante.';
  } else if (!coreGains && mastery <= 0 && minResPct <= 0 && ehp <= 0 && critical <= 0) {
    verdict = 'worse';
    headline = 'No te compensa';
    reason = `Tu pieza actual da igual o más ${masteryLabel} y defensa.`;
  } else if (!coreLosses && mastery >= 40 && minResPct >= -2) {
    verdict = 'better';
    headline = 'Te compensa';
    reason = `Ganas +${mastery} de ${masteryLabel} manteniendo tus PA/PM y tus resistencias estables.`;
  } else {
    verdict = 'trade';
    headline = 'Cambio con matices';
    const lossNotes: string[] = [];
    if (ap < 0) lossNotes.push(`${ap} PA`);
    if (mp < 0) lossNotes.push(`${mp} PM`);
    if (minResPct < 0) lossNotes.push(`${minResPct}% res. mínima`);
    if (mastery < 0) lossNotes.push(`${mastery} de ${masteryLabel}`);
    reason = lossNotes.length
      ? `Mejora parte de tu ficha, pero pierdes ${lossNotes.join(', ')}.`
      : 'Intercambia estadísticas secundarias; decide según tu rol.';
  }

  return { verdict, headline, reason, masteryLabel, diff };
}

/**
 * Elemental resistance of a piece summed over the four elements (fire, water, earth, air), as
 * the sheet's «Resistencia total»: elemental counts four times, «N elementos» N times.
 * Critical and rear resistance are not elemental and are left out.
 */
export function pieceResistanceTotal(characteristics: Characteristics | undefined): number {
  if (!characteristics) return 0;
  const single = (characteristics.res_fire ?? 0) + (characteristics.res_water ?? 0) + (characteristics.res_earth ?? 0) + (characteristics.res_air ?? 0);
  const random = (characteristics.random_resistances ?? []).reduce((sum, entry) => sum + entry.value * entry.elements, 0);
  return (characteristics.res_elemental ?? 0) * 4 + single + random;
}
