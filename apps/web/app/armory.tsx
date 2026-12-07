import { Axe, Circle, Footprints, Gem, Heart, Layers3, Link2, Mountain, PawPrint, Shield, Shirt, Sparkles, Swords, Watch, Wind } from 'lucide-react';
import { slotNames, type BuildResult } from './builder-data';

export const palettes = {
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

export function EquipmentIcon({ itemId, slot, graphic }: { itemId?: number; slot: number; graphic?: number }) {
  const Icon = equipmentIcons[slot] ?? Gem;
  const gfxId = typeof graphic === 'number' && Number.isSafeInteger(graphic) && graphic > 0 ? graphic : itemId ? previewIcons[itemId] : undefined;
  return <span className="gear-glyph" aria-hidden="true">
    <Icon size={20} strokeWidth={1.45} />
    {gfxId && <img src={`https://vertylo.github.io/wakassets/items/${gfxId}.png`} alt="" width={38} height={38}
      loading="lazy" decoding="async" onError={event => { event.currentTarget.hidden = true; }} />}
  </span>;
}

export function RunningJalato() {
  return <span className="jalato" aria-hidden="true"><span className="jalato-sheep">
    <span className="jalato-feet" /><span className="jalato-wool" /><span className="jalato-face" />
  </span></span>;
}

export function Armory({ title, level, pins, equipped, items, activeSlot, busy, name, graphics, onSlot }: {
  title: string; level: number; pins: Record<number, number>;
  equipped?: Record<number, number>; items?: NonNullable<BuildResult['build']>['items'];
  activeSlot: number; busy: boolean; name: (id: number) => string; graphics: Map<number, number | undefined>; onSlot: (id: number) => void;
}) {
  const chosen = new Map(items?.map(item => [item.slot, item.item_id]) ?? Object.entries(equipped ?? {}).map(([slot, id]) => [Number(slot), id] as const));
  const filled = chosen.size;
  const row = (id: number) => {
    const itemId = chosen.get(id);
    const pinned = !items && !itemId ? pins[id] : undefined;
    return <button type="button" key={id} className="armory-slot" data-filled={Boolean(itemId)}
      aria-pressed={activeSlot === id} onClick={() => onSlot(id)}>
      <EquipmentIcon itemId={itemId ?? pinned} slot={id} graphic={graphics.get(itemId ?? pinned ?? 0)} />
      <span><b>{slotNames[id]}</b><small>{itemId ? name(itemId) : pinned ? `Fijada · ${name(pinned)}` : 'Vacío'}</small></span>
    </button>;
  };
  return <section className="panel armory" aria-label="Armería del conjunto" aria-busy={busy}>
    <div className="armory-heading"><div><p>{items ? 'Vista de la propuesta' : 'Equipo actual'} · Nv. {level}</p><h2>{title.trim() || 'Conjunto sin nombre'}</h2></div>
      <span className="armory-count"><Swords size={15} /> {filled} / 15</span></div>
    <div className="armory-board">
      <div className="armory-wing">{[9, 6, 11, 10, 8, 5].map(row)}</div>
      <div className="armory-figure" aria-hidden="true">
        <div className="sigil"><span /><span /><span /><span /></div>
        <div className="armor"><i className="armor-cape" /><i className="armor-legs" /><i className="armor-body" />
          <i className="armor-helm" /><Heart className="armor-heart" size={17} /></div>
      </div>
      <div className="armory-wing">{[7, 1, 2, 3, 4, 12].map(row)}</div>
      <div className="armory-extra">{[13, 14, 15].map(row)}</div>
      {busy && <div className="armory-loading" role="status"><RunningJalato /><span>Calculando el conjunto…</span></div>}
    </div>
  </section>;
}
