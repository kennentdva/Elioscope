import { slotNames, type PieceEnchantment } from './builder-data.ts';
import { totalMastery, type CharacterSheet } from './character-sheet-logic.ts';
import { isSocketableSlot, maxShardLevel, shardCumulativeCost, shardFitsSocket } from './enchantments-logic.ts';

export type ShoppingListItem = {
  slot: number;
  itemId: number;
  kamas: number | null;
};

export type ShoppingListSummary = {
  missing: ShoppingListItem[];
  ownedCount: number;
  totalEquipped: number;
  totalKamas: number;
  unpricedCount: number;
  totalShards: number;
};

/**
 * Computes the shopping list for an equipped build: only pieces not in `inventory`,
 * their known kamas prices, unpriced count, and total magic shards (esquirlas) for the set.
 */
export function buildShoppingList(
  equipped: Record<number, number>,
  inventory: Record<number, number>,
  priceOf: (itemId: number) => number | null | undefined,
  enchantments?: Record<number, PieceEnchantment>,
  levelOf?: (itemId: number) => { level: number; no_shards?: boolean } | undefined,
): ShoppingListSummary {
  const missing: ShoppingListItem[] = [];
  let ownedCount = 0;
  let totalKamas = 0;
  let unpricedCount = 0;
  let totalShards = 0;

  // Track how many copies of each item ID we still have available in stock (handles 2 identical rings).
  const remaining = new Map<number, number>();
  for (const [idText, qty] of Object.entries(inventory)) {
    if (qty > 0) remaining.set(Number(idText), qty);
  }

  const entries = Object.entries(equipped)
    .map(([s, id]) => [Number(s), id] as const)
    .sort((a, b) => a[0] - b[0]);

  for (const [slot, itemId] of entries) {
    const have = remaining.get(itemId) ?? 0;
    if (have > 0) {
      ownedCount += 1;
      remaining.set(itemId, have - 1);
    } else {
      const raw = priceOf(itemId);
      const kamas = typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.round(raw) : null;
      missing.push({ slot, itemId, kamas });
      if (kamas !== null) totalKamas += kamas;
      else unpricedCount += 1;
    }

    const enc = enchantments?.[slot];
    const meta = levelOf?.(itemId);
    if (enc && meta && isSocketableSlot(slot, meta.no_shards)) {
      const cap = maxShardLevel(meta.level);
      for (const sock of enc.sockets) {
        if (sock.shard && shardFitsSocket(sock.shard, sock.color)) {
          totalShards += shardCumulativeCost(Math.min(cap, sock.level ?? cap));
        }
      }
    }
  }

  return {
    missing,
    ownedCount,
    totalEquipped: entries.length,
    totalKamas,
    unpricedCount,
    totalShards,
  };
}

/** Plain-text shopping checklist ready to copy to Discord or notes. */
export function formatShoppingListText(
  title: string,
  summary: ShoppingListSummary,
  nameOf: (itemId: number) => string,
): string {
  const fmt = (n: number) => new Intl.NumberFormat('es').format(n);
  const lines = [`Lista de compra — ${title}`];
  if (!summary.missing.length) {
    lines.push('✓ Ya tienes todas las piezas equipadas.');
  } else {
    for (const item of summary.missing) {
      const priceText = item.kamas !== null ? `${fmt(item.kamas)} K` : 'sin precio';
      lines.push(`- [${slotNames[item.slot] ?? item.slot}] ${nameOf(item.itemId)}: ${priceText}`);
    }
    const parts = [
      summary.totalKamas > 0 ? `${fmt(summary.totalKamas)} K` : null,
      summary.unpricedCount > 0 ? `${summary.unpricedCount} sin precio` : null,
    ].filter(Boolean);
    lines.push(`Total piezas (${summary.missing.length}): ${parts.join(' + ') || '0 K'}`);
  }
  if (summary.totalShards > 0) {
    lines.push(`Esquirlas del set: ${fmt(summary.totalShards)}`);
  }
  return lines.join('\n');
}

export type BuildCompareRow = {
  key: string;
  label: string;
  icon?: string;
  before: number;
  after: number;
  delta: number;
  unit?: string;
  /** True when lower is better (e.g. kamas cost). */
  lowerIsBetter?: boolean;
};

/** Side-by-side key stat and cost comparison between the active build and a saved variant. */
export function compareBuildSheets(
  current: CharacterSheet,
  variant: CharacterSheet,
  currentCost?: number,
  variantCost?: number,
): BuildCompareRow[] {
  const minRes = (sheet: CharacterSheet) =>
    sheet.resistancePercent.length ? Math.round(Math.min(...sheet.resistancePercent)) : 0;
  const rows: BuildCompareRow[] = [
    { key: 'ap', label: 'PA', icon: 'AP', before: current.values.ap ?? 0, after: variant.values.ap ?? 0, delta: (variant.values.ap ?? 0) - (current.values.ap ?? 0) },
    { key: 'mp', label: 'PM', icon: 'MP', before: current.values.mp ?? 0, after: variant.values.mp ?? 0, delta: (variant.values.mp ?? 0) - (current.values.mp ?? 0) },
    { key: 'range', label: 'Alcance', icon: 'RANGE', before: current.values.range ?? 0, after: variant.values.range ?? 0, delta: (variant.values.range ?? 0) - (current.values.range ?? 0) },
    { key: 'wp', label: 'PW', icon: 'WP', before: current.values.wp ?? 0, after: variant.values.wp ?? 0, delta: (variant.values.wp ?? 0) - (current.values.wp ?? 0) },
    { key: 'mastery', label: 'Dominio total', icon: 'DMG_IN_PERCENT', before: Math.round(totalMastery(current)), after: Math.round(totalMastery(variant)), delta: Math.round(totalMastery(variant)) - Math.round(totalMastery(current)) },
    { key: 'critical', label: 'Golpe crítico', icon: 'FEROCITY', before: current.values.critical ?? 0, after: variant.values.critical ?? 0, delta: (variant.values.critical ?? 0) - (current.values.critical ?? 0), unit: '%' },
    { key: 'res', label: 'Resistencia mín.', icon: 'RES_IN_PERCENT', before: minRes(current), after: minRes(variant), delta: minRes(variant) - minRes(current), unit: '%' },
    { key: 'ehp', label: 'PdV efectivos', icon: 'HP', before: Math.round(current.effectiveHp), after: Math.round(variant.effectiveHp), delta: Math.round(variant.effectiveHp) - Math.round(current.effectiveHp) },
  ];
  if (currentCost !== undefined && variantCost !== undefined && (currentCost > 0 || variantCost > 0)) {
    rows.push({
      key: 'kamas',
      label: 'Faltante (K)',
      icon: 'PROSPECTION',
      before: currentCost,
      after: variantCost,
      delta: variantCost - currentCost,
      unit: ' K',
      lowerIsBetter: true,
    });
  }
  return rows;
}
