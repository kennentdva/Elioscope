/**
 * Data of the «Exportar como imagen» picture of a build: its pieces in the order of Wakfu's
 * character sheet and the main numbers. Pure; `build-image.ts` draws it.
 */
export const sheetSlotOrder = [9, 6, 11, 7, 10, 8, 5, 3, 4, 1, 2, 12, 13, 14, 15];

export type BuildImagePiece = { slot: number; name: string; level: number | null; quality: number | null; sublimation: string | null };

export function buildImagePieces(
  equipped: Record<number, number>,
  itemOf: (id: number) => { name: string; level?: number; quality?: number } | undefined,
  sublimationOf: (slot: number) => string | null = () => null,
): BuildImagePiece[] {
  return sheetSlotOrder.flatMap(slot => {
    const id = equipped[slot];
    if (!id) return [];
    const item = itemOf(id);
    return [{ slot, name: item?.name ?? `Objeto ${id}`, level: item?.level ?? null, quality: item?.quality ?? null, sublimation: sublimationOf(slot) }];
  });
}
