/**
 * «Qué me falta para estas builds»: the pieces of several builds together, minus what the player
 * already holds, grouped by how each is obtained (craft, drop, buy…) and ordered by how much is
 * left to get. Pure; the component knows recipes, drops, prices and holders.
 */
import type { PieceOrigin } from './item-origin-logic.ts';

export type PlanBuild = { id: string; title: string; equipped: Record<number, number> };
export type PlanItem = { id: number; name: string; needed: number; owned: number; builds: string[]; origin: PieceOrigin };
export type PlanGroup = { origin: Exclude<PieceOrigin, 'owned'>; items: PlanItem[] };
export type AcquisitionPlan = { groups: PlanGroup[]; missing: number; owned: number };

export function acquisitionPlan(
  builds: readonly PlanBuild[],
  ownedOf: (id: number) => number,
  /** How a piece is obtained when the player does not have it. */
  sourceOf: (id: number) => Exclude<PieceOrigin, 'owned'>,
  nameOf: (id: number) => string,
): AcquisitionPlan {
  const needs = new Map<number, { needed: number; builds: string[] }>();
  for (const build of builds) {
    for (const id of Object.values(build.equipped)) {
      if (!id) continue;
      const entry = needs.get(id) ?? { needed: 0, builds: [] };
      entry.needed++;
      if (!entry.builds.includes(build.title)) entry.builds.push(build.title);
      needs.set(id, entry);
    }
  }
  const groups = new Map<Exclude<PieceOrigin, 'owned'>, PlanItem[]>();
  let missing = 0;
  let owned = 0;
  for (const [id, { needed, builds: inBuilds }] of needs) {
    const have = Math.max(0, ownedOf(id));
    if (have >= needed) { owned += needed; continue; }
    owned += have;
    missing += needed - have;
    const origin = sourceOf(id);
    groups.set(origin, [...(groups.get(origin) ?? []), { id, name: nameOf(id), needed, owned: have, builds: inBuilds, origin }]);
  }
  const left = (item: PlanItem) => item.needed - item.owned;
  return {
    groups: [...groups].map(([origin, items]) => ({
      origin,
      items: items.sort((a, b) => left(b) - left(a) || a.name.localeCompare(b.name, 'es')),
    })).sort((a, b) => b.items.length - a.items.length),
    missing,
    owned,
  };
}
