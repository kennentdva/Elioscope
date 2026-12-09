'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { DungeonEntry, ProfessionsIndex } from './builder-data';
import { dropIndex, journalDrops, originSummary, pieceOrigin, pieceOriginLabels, type DropInfo, type MonsterDrops, type PieceOrigin } from './item-origin-logic';

/** What the app knows about the player, to say where a piece comes from. */
export type OriginContext = {
  jobLevels: Record<number, number>;
  /** Stock in the chosen scope (character, + bank…). */
  inventory: Record<number, number>;
  journal: readonly DungeonEntry[];
  prices: ReadonlyMap<number, number>;
  /** Who holds the item: characters and banks. */
  holders: (itemId: number) => { where: string; count: number }[];
};

// The community drop table (about 600 KB) loads once, only when a piece card needs it.
let dropsPromise: Promise<Map<number, DropInfo>> | null = null;
export function useDropIndex(): Map<number, DropInfo> | null {
  const [index, setIndex] = useState<Map<number, DropInfo> | null>(null);
  useEffect(() => {
    let live = true;
    dropsPromise ??= fetch('https://vertylo.github.io/wakassets/jsons/monsterDrops.json', { referrerPolicy: 'no-referrer' })
      .then(response => (response.ok ? response.json() as Promise<MonsterDrops> : []))
      .then(dropIndex)
      .catch(() => { dropsPromise = null; return new Map(); });
    dropsPromise.then(value => { if (live) setIndex(value); });
    return () => { live = false; };
  }, []);
  return index;
}

const pct = (rate: number) => `${(rate * 100).toLocaleString('es', { maximumFractionDigits: rate < 0.01 ? 2 : 1 })} %`;

/** Drop, Diario and holders lines for one piece (the recipe part stays in ItemSource). */
export function ItemOrigin({ itemId, itemName, ctx }: { itemId: number; itemName: string; ctx: OriginContext }) {
  const drops = useDropIndex();
  const drop = drops?.get(itemId);
  const fell = useMemo(() => journalDrops(ctx.journal, itemName), [ctx.journal, itemName]);
  const holders = ctx.holders(itemId);
  const price = ctx.prices.get(itemId);
  return (
    <div className="item-origin">
      {holders.length > 0 && <p><b>La tienen:</b> {holders.map(holder => `${holder.where} ×${holder.count}`).join(' · ')}</p>}
      {drop && <p><b>Botín:</b> la sueltan {drop.monsters} {drop.monsters === 1 ? 'monstruo' : 'monstruos'}, hasta un {pct(drop.bestRate)} sin prospección.</p>}
      {fell.length > 0 && <p><b>Te cayó en:</b> {fell.map(entry => `${entry.where}${entry.quantity > 1 ? ` (×${entry.quantity})` : ''}`).join(' · ')}</p>}
      {price ? <p><b>Precio conocido:</b> {price.toLocaleString('es')} ₭</p> : null}
      {!holders.length && !drop && !fell.length && !price && drops && <p className="sheet-note">Sin datos de botín ni precio para esta pieza.</p>}
    </div>
  );
}

/** «Faltan N piezas: …» for the open build, with the origin of each piece. */
export function BuildOrigins({ equipped, name, index, ctx, icon, levelOf }: {
  equipped: Record<number, number>;
  /** The piece's picture (Guía «Tu equipo»), by item and slot. */
  icon?: (id: number, slot: number) => ReactNode;
  levelOf?: (id: number) => number | undefined;
  name: (id: number) => string;
  index: ProfessionsIndex | null;
  ctx: OriginContext;
}) {
  const drops = useDropIndex();
  const pieces = useMemo(() => Object.entries(equipped).filter(([, id]) => id > 0).map(([slot, id]) => ({ slot: Number(slot), id })), [equipped]);
  const rows = useMemo(() => pieces.map(({ slot, id }) => {
    const recipes = index?.recipes.filter(recipe => recipe.result_id === id) ?? [];
    const owned = ctx.holders(id).reduce((sum, holder) => sum + holder.count, 0);
    const origin: PieceOrigin = pieceOrigin({ owned, recipes, jobLevels: ctx.jobLevels, inventory: ctx.inventory, drop: drops?.get(id), price: ctx.prices.get(id) });
    return { id, slot, origin };
  }), [pieces, index, ctx, drops]);
  if (!pieces.length) return null;
  const summary = originSummary(rows.map(row => row.origin));
  const missing = rows.filter(row => row.origin !== 'owned').length;
  return (
    <section className="build-origins" aria-label="De dónde sale tu build">
      <h3>De dónde sale tu build</h3>
      <p>{missing ? `Te faltan ${missing} de ${rows.length} piezas: ` : 'Tienes todas las piezas. '}
        {summary.map(entry => `${entry.count} ${pieceOriginLabels[entry.origin].toLowerCase()}`).join(' · ')}</p>
      <ul>
        {rows.map(row => (
          <li key={`${row.slot}-${row.id}`} data-origin={row.origin}>
            {icon && <span className="build-origin-icon">{icon(row.id, row.slot)}</span>}
            <span>{name(row.id)}{levelOf?.(row.id) !== undefined && <small> · Niv. {levelOf(row.id)}</small>}</span>
            <b>{pieceOriginLabels[row.origin]}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}
