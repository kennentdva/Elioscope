/**
 * Where a build piece comes from: crafted (and whether this character can), dropped (the
 * community drop table, plus where the Diario saw it fall for you), bought (price you know) or
 * already owned (by whom). Only facts the app has; nothing invented.
 */
import type { DungeonEntry, ProfessionRecipe } from './builder-data.ts';

export type MonsterDrops = { id: number; drops: { itemId: number; rate: string | number }[] }[];
export type DropInfo = { monsters: number; bestRate: number };

/** itemId → how many monsters drop it and the best rate (0–1). */
export function dropIndex(table: MonsterDrops): Map<number, DropInfo> {
  const out = new Map<number, DropInfo>();
  for (const monster of Array.isArray(table) ? table : []) {
    for (const drop of Array.isArray(monster?.drops) ? monster.drops : []) {
      const rate = Number(drop.rate);
      if (!Number.isSafeInteger(drop.itemId) || !Number.isFinite(rate) || rate <= 0) continue;
      const known = out.get(drop.itemId);
      out.set(drop.itemId, { monsters: (known?.monsters ?? 0) + 1, bestRate: Math.max(known?.bestRate ?? 0, Math.min(1, rate)) });
    }
  }
  return out;
}

/** Fights in the Diario where this item fell, newest first: dungeon (or first enemy) and when. */
export function journalDrops(journal: readonly DungeonEntry[], itemName: string, limit = 3): { where: string; quantity: number }[] {
  const wanted = itemName.trim().toLocaleLowerCase('es');
  if (!wanted) return [];
  const seen = new Map<string, number>();
  for (const entry of [...journal].reverse()) {
    const hit = entry.loot?.find(loot => loot.name.trim().toLocaleLowerCase('es') === wanted);
    if (!hit) continue;
    const where = entry.dungeon?.trim() || entry.enemies?.[0]?.name || 'un combate';
    seen.set(where, (seen.get(where) ?? 0) + hit.quantity);
    if (seen.size >= limit) break;
  }
  return [...seen].map(([where, quantity]) => ({ where, quantity }));
}

export type PieceOrigin = 'owned' | 'craft-now' | 'craft' | 'drop' | 'buy' | 'unknown';

/**
 * The best way to get one piece, in the order a player would try: already have it, craft it now,
 * craft it (job too low or missing materials), drop it, buy it.
 */
export function pieceOrigin(input: {
  owned: number;
  recipes: readonly Pick<ProfessionRecipe, 'job_id' | 'level' | 'ingredients'>[];
  jobLevels: Record<number, number>;
  inventory: Record<number, number>;
  drop?: DropInfo;
  price?: number;
}): PieceOrigin {
  if (input.owned > 0) return 'owned';
  const canCraft = input.recipes.some(recipe => (input.jobLevels[recipe.job_id] ?? 0) >= recipe.level
    && recipe.ingredients.every(([id, need]) => (input.inventory[id] ?? 0) >= need));
  if (canCraft) return 'craft-now';
  if (input.recipes.length) return 'craft';
  if (input.drop) return 'drop';
  if (input.price) return 'buy';
  return 'unknown';
}

export const pieceOriginLabels: Record<PieceOrigin, string> = {
  owned: 'Ya la tienes',
  'craft-now': 'Puedes fabricarla ya',
  craft: 'Se fabrica',
  drop: 'Botín',
  buy: 'Comprar',
  unknown: 'Sin datos',
};

/** «Faltan 6 piezas: 2 botín, 3 fabricar, 1 comprar» for a whole build. */
export function originSummary(origins: readonly PieceOrigin[]): { origin: PieceOrigin; count: number }[] {
  const order: PieceOrigin[] = ['owned', 'craft-now', 'craft', 'drop', 'buy', 'unknown'];
  return order.map(origin => ({ origin, count: origins.filter(entry => entry === origin).length })).filter(entry => entry.count > 0);
}
