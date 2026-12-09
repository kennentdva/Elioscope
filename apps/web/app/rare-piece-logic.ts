/**
 * Is a relic or epic worth its unique place? A build carries one relic and one epic at most, so
 * each should beat the best ordinary (mythic, legendary…) piece of its slot. The check compares
 * whole character sheets, so the build's own elements, PA and PM count.
 *
 * In the 1.94 catalog a chestplate gives PA *or* PM; nearly only relics and epics give both.
 * That extra point is easy to overpay for with mastery and resistance.
 */
import { totalMastery, type CharacterSheet } from './character-sheet-logic.ts';

export type SheetSummary = { ap: number; mp: number; range: number; wp: number; mastery: number; resistance: number; hp: number; critical: number };

export function summarizeSheet(sheet: Pick<CharacterSheet, 'mastery' | 'values' | 'resistance'>): SheetSummary {
  const v = sheet.values;
  return {
    ap: v.ap ?? 0, mp: v.mp ?? 0, range: v.range ?? 0, wp: v.wp ?? 0,
    mastery: totalMastery(sheet), resistance: Math.min(...sheet.resistance), hp: v.hp ?? 0, critical: v.critical ?? 0,
  };
}

/** Relic (5) and epic (7) in Wakfu's rarity scale. */
export const isRareQuality = (quality: number | undefined) => quality === 5 || quality === 7;

export type RareCandidate = { id: number; level: number; quality?: number };
export type RareCheck = {
  /** The best ordinary piece of the slot to compare with. */
  alternative: number;
  /** The rare piece minus the alternative (positive: the rare piece gives more). */
  diff: SheetSummary;
  /** worse: gives nothing the other doesn't and loses stats; better: loses nothing; trade: gains and losses. */
  verdict: 'worse' | 'trade' | 'better';
};

const keyPoints = (s: SheetSummary) => s.ap + s.mp + s.range + s.wp;

/**
 * `sheetWith(id)` is the build's sheet with that piece in the slot. Alternatives are ordinary
 * pieces up to the build level and at most 25 levels below the rare one; the best keeps the
 * most PA (the hardest point to find), then PM, range and WP, then mastery and resistance.
 */
export function rarePieceCheck(
  rare: RareCandidate,
  candidates: readonly RareCandidate[],
  buildLevel: number,
  sheetWith: (id: number) => SheetSummary,
): RareCheck | null {
  if (!isRareQuality(rare.quality)) return null;
  const pool = candidates.filter(item => item.id !== rare.id && !isRareQuality(item.quality)
    && item.level <= Math.max(buildLevel, rare.level) && item.level >= rare.level - 25);
  if (!pool.length) return null;
  const scored = pool.map(item => ({ item, sheet: sheetWith(item.id) }))
    .sort((a, b) => b.sheet.ap - a.sheet.ap || keyPoints(b.sheet) - keyPoints(a.sheet) || b.sheet.mastery - a.sheet.mastery || b.sheet.resistance - a.sheet.resistance);
  const best = scored[0];
  const mine = sheetWith(rare.id);
  const diff = Object.fromEntries((Object.keys(mine) as (keyof SheetSummary)[])
    .map(key => [key, mine[key] - best.sheet[key]])) as SheetSummary;
  const gains = keyPoints(diff) > 0 || diff.mastery > 0 || diff.resistance > 0 || diff.hp > 0 || diff.critical > 0;
  const losses = (Object.values(diff) as number[]).some(value => value < 0);
  return { alternative: best.item.id, diff, verdict: !losses ? 'better' : gains ? 'trade' : 'worse' };
}

/** PA, PM, range and WP that equipping a piece would take away («se me olvida que…»). */
export function keyLosses(before: SheetSummary, after: SheetSummary): string[] {
  const labels: [keyof SheetSummary, string][] = [['ap', 'PA'], ['mp', 'PM'], ['range', 'alcance'], ['wp', 'PW']];
  return labels.flatMap(([key, label]) => after[key] < before[key] ? [`${before[key] - after[key]} ${label}`] : []);
}
