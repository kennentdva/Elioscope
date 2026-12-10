import { slotNames, type Stats } from './builder-data.ts';

/** Slots every build fills; the second hand (two-handed weapons) and pet, mount and costume are optional. */
const CORE_SLOTS = [1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export type GearAudit = {
  /** 0–100: how close the equipped totals come to the forge's proposal; null without both. */
  score: number | null;
  /** Stats where the equipped set falls short of the proposal, worst first. */
  short: { label: string; have: number; want: number }[];
  empty: string[];
};

const minResistance = (stats: Stats) => (stats.resistance.length ? Math.min(...stats.resistance) : 0);

/**
 * «Mi equipo» at a glance: the share of the proposal's AP, MP, critical and lowest resistance the
 * equipped set reaches (each capped at 100 %, so a surplus in one stat doesn't hide a gap in another),
 * and the core slots left empty.
 */
export function auditGear(equipped: Record<number, number>, current: Stats | null, proposal: Stats | null): GearAudit {
  const empty = CORE_SLOTS.filter(slot => !equipped[slot]).map(slot => slotNames[slot]);
  if (!current || !proposal) return { score: null, short: [], empty };
  const rows = [
    { label: 'PA', have: current.ap, want: proposal.ap },
    { label: 'PM', have: current.mp, want: proposal.mp },
    { label: 'Crítico', have: current.critical, want: proposal.critical },
    { label: 'Resistencia mínima', have: minResistance(current), want: minResistance(proposal) },
  ].filter(row => row.want > 0);
  if (!rows.length) return { score: null, short: [], empty };
  const share = (row: { have: number; want: number }) => Math.max(0, Math.min(1, row.have / row.want));
  const score = Math.round(100 * rows.reduce((sum, row) => sum + share(row), 0) / rows.length);
  const short = rows.filter(row => row.have < row.want).sort((a, b) => share(a) - share(b));
  return { score, short, empty };
}
