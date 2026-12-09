import { Axe, Circle, Footprints, Gem, Layers3, Link2, Mountain, PawPrint, Shield, Shirt, Sparkles, Watch, Wind } from 'lucide-react';

export const palettes = {
  panel: 'Panel Wakfu',
  wakfu: 'Pergamino Krosmoz',
  energia: 'Energía Wakfu',
  moon: 'Isla de Moon',
  brakmar: 'Forja de Brâkmar',
  astrub: 'Bosque de Astrub',
} as const;
export type Palette = keyof typeof palettes;

const equipmentIcons: Record<number, typeof Shield> = {
  1: Axe, 2: Shield, 3: Circle, 4: Circle, 5: Footprints, 6: Gem, 7: Layers3, 8: Link2, 9: Mountain,
  10: Shirt, 11: Shield, 12: Watch, 13: PawPrint, 14: Wind, 15: Sparkles,
};
const previewIcons: Record<number, number> = {
  9257: 1207022, 9392: 1389392, 9483: 1349483, 9489: 1199489, 9495: 1329495, 9507: 1369507,
};

/** Official Wakfu equipment-type icons (`wakassets/itemTypes/<id>.png`) for each empty slot. */
export const slotItemTypes: Record<number, number> = {
  1: 518, 2: 520, 3: 103, 4: 103, 5: 119, 6: 120, 7: 132, 8: 133,
  9: 134, 10: 136, 11: 138, 12: 646, 13: 582, 14: 611, 15: 647,
};

export const ankamaItemIcon = (gfxId: number) => `https://static.ankama.com/wakfu/portal/game/item/115/${gfxId}.png`;

/** An item picture (sublimation scroll, resource…) from wakassets, then Ankama's CDN. */
export function ItemPicture({ gfxId, size = 24 }: { gfxId?: number; size?: number }) {
  if (!gfxId) return null;
  return <img key={gfxId} className="item-picture" src={`https://vertylo.github.io/wakassets/items/${gfxId}.png`} alt="" width={size} height={size}
    loading="lazy" decoding="async" onError={event => {
      const img = event.currentTarget;
      if (!img.dataset.fallback) { img.dataset.fallback = '1'; img.src = ankamaItemIcon(gfxId); return; }
      img.hidden = true;
    }} />;
}

export function EquipmentIcon({ itemId, slot, graphic }: { itemId?: number; slot: number; graphic?: number }) {
  const Icon = equipmentIcons[slot] ?? Gem;
  const gfxId = typeof graphic === 'number' && Number.isSafeInteger(graphic) && graphic > 0 ? graphic : itemId ? previewIcons[itemId] : undefined;
  const slotType = !gfxId && !itemId ? slotItemTypes[slot] : undefined;
  const src = gfxId
    ? `https://vertylo.github.io/wakassets/items/${gfxId}.png`
    : slotType
      ? `https://vertylo.github.io/wakassets/itemTypes/${slotType}.png`
      : undefined;
  return <span className="gear-glyph" data-empty={Boolean(slotType)} aria-hidden="true">
    <Icon size={20} strokeWidth={1.45} />
    {src && <img key={src} src={src} alt="" width={slotType ? 26 : 38} height={slotType ? 26 : 38}
      loading="lazy" decoding="async" onError={event => {
        // wakassets lacks some new items (or rate-limits): Ankama's own CDN has every item picture.
        const img = event.currentTarget;
        if (gfxId && !img.dataset.fallback) { img.dataset.fallback = '1'; img.src = ankamaItemIcon(gfxId); return; }
        img.hidden = true;
      }} />}
  </span>;
}

export function RunningJalato() {
  return <span className="jalato" aria-hidden="true"><span className="jalato-sheep">
    <span className="jalato-feet" /><span className="jalato-wool" /><span className="jalato-face" />
  </span></span>;
}
