'use client';

import { WakfuIcon, WakfuJobIcon } from './wakfu-icons';
import { useEffect, useState } from 'react';
import { ItemPicture } from './armory';
import { loadProfessionsIndex, type ProfessionsIndex } from './builder-data';
import { fmt } from './builder-logic';
import { professionName } from './professions-logic';
import { ItemOrigin, type OriginContext } from './item-origin';

/**
 * «Cómo se obtiene» in the piece card: the game's recipes (profession, level and materials)
 * with a hand-off to Oficios. Pieces without a recipe come from drops, quests or shops; Elioscope
 * has no monster drop table yet, so it says so instead of guessing.
 */
export function ItemSource({ itemId, owned, onCraft, itemName: pieceName, origin }: { itemId: number; owned: number; onCraft?: (itemId: number) => void; itemName?: string; origin?: OriginContext }) {
  const [index, setIndex] = useState<ProfessionsIndex | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    loadProfessionsIndex().then(value => { if (live) setIndex(value); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, []);
  if (failed) return null;
  if (!index) return <p className="sheet-note">Buscando cómo se obtiene…</p>;
  const recipes = index.recipes.filter(recipe => recipe.result_id === itemId);
  const byId = new Map(index.items.map(item => [item.id, item]));
  const itemName = (id: number) => byId.get(id)?.name ?? `Objeto ${id}`;
  return (
    <section className="item-source" aria-label="Cómo se obtiene">
      <h3>Cómo se obtiene</h3>
      {owned > 0 && <p className="item-source-owned">Ya tienes {fmt(owned)} {owned === 1 ? 'copia' : 'copias'}.</p>}
      {recipes.length > 0 ? <>
        {recipes.slice(0, 2).map(recipe => (
          <div key={recipe.id} className="item-source-recipe">
            <p><WakfuJobIcon jobId={recipe.job_id} size={18} /> Se fabrica: <b>{professionName(recipe.job_id)}</b> nv. {recipe.level}</p>
            <ul>
              {recipe.ingredients.map(([id, quantity]) => <li key={id}><span><ItemPicture gfxId={byId.get(id)?.gfx_id} size={18} /> {itemName(id)}</span><b>×{fmt(quantity)}</b></li>)}
            </ul>
          </div>
        ))}
        {onCraft && <button type="button" className="button secondary compact" onClick={() => onCraft(itemId)}>Planificar en Oficios</button>}
      </> : (
        <p className="sheet-note"><WakfuIcon icon="loot" size={14} /> No se fabrica: se consigue como botín, en misiones o en tiendas.</p>
      )}
      {origin && <ItemOrigin itemId={itemId} itemName={pieceName ?? index.items.find(item => item.id === itemId)?.name ?? ''} ctx={origin} />}
    </section>
  );
}
