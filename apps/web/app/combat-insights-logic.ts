import { aggregateFighterSpells, type NativeEnemyCard, type NativeFight, type NativeFighter } from './combat-native.ts';

export interface TurnDamagePoint {
  /** 1-based turn index for display (T1, T2, ...). */
  index: number;
  direct: number;
  indirect: number;
  total: number;
}

export interface TurnDamageSeries {
  turns: TurnDamagePoint[];
  max: number;
  average: number;
  peakIndex: number | null;
  peakDamage: number;
}

export type CombatInsightTone = 'neutral' | 'good' | 'warn';

export interface CombatInsight {
  id: string;
  label: string;
  detail: string;
  tone: CombatInsightTone;
}

const ELEMENT_LABEL: Record<string, string> = {
  fire: 'Fuego',
  water: 'Agua',
  earth: 'Tierra',
  air: 'Aire',
  light: 'Luz',
  stasis: 'Stasis',
  chromatic: 'Cromático',
  neutral: 'Neutral',
};

function selectFighters(fight: NativeFight, sideFilter: 'allies' | 'enemies' | 'all'): NativeFighter[] {
  const list =
    sideFilter === 'allies'
      ? fight.fighters.filter(f => f.isAlly)
      : sideFilter === 'enemies'
        ? fight.fighters.filter(f => !f.isAlly)
        : fight.fighters;
  return list.length > 0 || sideFilter === 'enemies' ? list : fight.fighters;
}

/**
 * Builds a per-turn direct/indirect damage series across the selected side.
 * Turn slots are aligned by each fighter's turn order (T1, T2, ...) so multi-character fights
 * produce a clean, readable rhythm chart.
 */
export function buildTurnSeries(
  fight: NativeFight,
  sideFilter: 'allies' | 'enemies' | 'all' = 'allies',
): TurnDamageSeries {
  const fighters = selectFighters(fight, sideFilter);
  const maxTurns = fighters.reduce((m, f) => Math.max(m, f.turns.length), 0);
  if (maxTurns === 0) {
    return { turns: [], max: 0, average: 0, peakIndex: null, peakDamage: 0 };
  }
  const turns: TurnDamagePoint[] = [];
  for (let i = 0; i < maxTurns; i++) {
    let direct = 0;
    let indirect = 0;
    for (const fighter of fighters) {
      const turn = fighter.turns[i];
      if (!turn) continue;
      for (const sp of turn.spells) {
        for (const hit of sp.hits) direct += hit.amount || 0;
      }
      for (const other of turn.others) {
        indirect += other.amount || 0;
      }
    }
    turns.push({ index: i + 1, direct, indirect, total: direct + indirect });
  }
  let max = 0;
  let peakIndex: number | null = null;
  let sum = 0;
  for (const pt of turns) {
    sum += pt.total;
    if (pt.total > max) {
      max = pt.total;
      peakIndex = pt.index;
    }
  }
  const activeTurns = turns.filter(t => t.total > 0).length || turns.length;
  const average = activeTurns > 0 ? Math.round(sum / activeTurns) : 0;
  return { turns, max, average, peakIndex, peakDamage: max };
}

/**
 * Produces concise, evidence-based tactical takeaways from the real combat log
 * (and any enemy card read during this fight). Never invents numbers or mechanics.
 */
export function interpretFight(
  fight: NativeFight,
  enemyCards?: Record<string, NativeEnemyCard> | null,
): CombatInsight[] {
  const insights: CombatInsight[] = [];
  const allies = fight.fighters.filter(f => f.isAlly);
  const roster = allies.length > 0 ? allies : fight.fighters;
  const totalDamage = roster.reduce((s, f) => s + f.damage, 0);
  if (totalDamage <= 0) return insights;

  const series = buildTurnSeries(fight, allies.length > 0 ? 'allies' : 'all');
  if (series.turns.length >= 2 && series.peakIndex !== null && series.average > 0) {
    const pctOver = Math.round(((series.peakDamage - series.average) / series.average) * 100);
    insights.push({
      id: 'peak-turn',
      label: `Pico en T${series.peakIndex}`,
      detail: pctOver >= 15 ? `+${pctOver}% sobre la media` : `media ${series.average.toLocaleString('es-CO')}/t`,
      tone: pctOver >= 25 ? 'good' : 'neutral',
    });
  }

  // Top contributing spell across allies
  const spellTotals = new Map<string, number>();
  for (const fighter of roster) {
    for (const sp of aggregateFighterSpells(fighter)) {
      if (sp.damage <= 0) continue;
      spellTotals.set(sp.name, (spellTotals.get(sp.name) ?? 0) + sp.damage);
    }
  }
  let topSpell: [string, number] | null = null;
  for (const entry of spellTotals.entries()) {
    if (!topSpell || entry[1] > topSpell[1]) topSpell = entry;
  }
  if (topSpell) {
    const share = Math.round((topSpell[1] / totalDamage) * 100);
    if (share >= 15) {
      insights.push({
        id: 'top-spell',
        label: topSpell[0],
        detail: `${share}% del daño`,
        tone: 'neutral',
      });
    }
  }

  // Critical hit rate across allies
  const totalCasts = roster.reduce((s, f) => s + f.casts, 0);
  const totalCrits = roster.reduce((s, f) => s + f.crits, 0);
  if (totalCasts >= 3) {
    const critRate = Math.round((totalCrits / totalCasts) * 100);
    insights.push({
      id: 'crit-rate',
      label: `${critRate}% críticos`,
      detail: `${totalCrits}/${totalCasts} lanzamientos`,
      tone: critRate >= 40 ? 'good' : 'neutral',
    });
  }

  // Indirect damage weight (DoTs, glyphs, beacons, bombs, passives)
  const indirect = roster.reduce((s, f) => s + (f.damageIndirect ?? 0), 0);
  if (indirect > 0) {
    const share = Math.round((indirect / totalDamage) * 100);
    if (share >= 20) {
      insights.push({
        id: 'indirect-share',
        label: `${share}% daño indirecto`,
        detail: 'sangrados, glifos o pasivas',
        tone: 'neutral',
      });
    }
  }

  // Element match vs read enemy cards
  if (enemyCards && Object.keys(enemyCards).length > 0 && fight.elements.length > 0) {
    const mainEl = fight.elements[0]?.element;
    if (mainEl && ['fire', 'water', 'earth', 'air'].includes(mainEl)) {
      const cards = Object.values(enemyCards).filter(c => c.weakest.length > 0);
      if (cards.length > 0) {
        const hitWeak = cards.some(c => c.weakest.includes(mainEl));
        const weakNames = [...new Set(cards.flatMap(c => c.weakest))].map(e => ELEMENT_LABEL[e] ?? e);
        if (hitWeak) {
          insights.push({
            id: 'element-match',
            label: `Punto débil: ${ELEMENT_LABEL[mainEl] ?? mainEl}`,
            detail: 'elemento principal aprovechado',
            tone: 'good',
          });
        } else if (weakNames.length > 0) {
          insights.push({
            id: 'element-mismatch',
            label: `Débil a ${weakNames.join(' / ')}`,
            detail: `pegaste más con ${ELEMENT_LABEL[mainEl] ?? mainEl}`,
            tone: 'warn',
          });
        }
      }
    }
  }

  return insights.slice(0, 4);
}
