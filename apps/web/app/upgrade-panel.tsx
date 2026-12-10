'use client';

import { Lock, LockOpen, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { SocketShape } from './enchantments-panel';
import { rankOffers, saveSocketCost, storedScanOffers, storedSocketCost, type ScanOffers } from './market-scan-logic';
import { EquipmentIcon } from './armory';
import { slotNames, type IndexItem, type PieceEnchantment } from './builder-data';
import { fmt } from './builder-logic';
import { enchantmentCharacteristics, isSocketableSlot } from './enchantments-logic';
import { kamasText } from './set-forge-logic';
import { suggestUpgrades, valueForMoney, type SheetGain, type Upgrade, type UpgradeForm } from './upgrade-logic';

const deltaLabels: [keyof SheetGain, string][] = [
  ['ap', 'PA'], ['mp', 'PM'], ['range', 'alcance'], ['wp', 'PW'], ['critical', '% crít.'], ['mastery', 'dominio'], ['resistance', 'res.'], ['hp', 'PdV'],
];

/**
 * «Mejorar mi build»: piece-by-piece changes over what the character wears, with what each
 * one gains, what it costs and the shards it leaves behind. 📌 on a worn piece = never change it.
 */
export function UpgradePanel({ items, level, equipped, enchantments, form, base, hpPercent, pins, excluded, prices, inventory, name, graphics, busy, onApply, onTogglePin }: {
  items: IndexItem[];
  level: number;
  equipped: Record<number, number>;
  enchantments: Record<number, PieceEnchantment>;
  form: UpgradeForm;
  base: Record<string, number>;
  hpPercent: number;
  pins: Record<number, number>;
  excluded: number[];
  prices: Map<number, number>;
  inventory: Record<number, number>;
  name: (id: number) => string;
  graphics: Map<number, number | undefined>;
  busy: boolean;
  onApply: (pieces: Record<number, number>) => void;
  onTogglePin?: (slot: number, id: number) => void;
}) {
  const [changes, setChanges] = useState<Upgrade[] | null>(null);
  const [order, setOrder] = useState<'gain' | 'price'>('gain');
  const [offers, setOffers] = useState<ScanOffers>({});
  const [socketCost, setSocketCost] = useState(0);
  const byId = useMemo(() => new Map(items.map(item => [item.item_id, item])), [items]);
  const locked = useMemo(() => new Set(Object.entries(pins).filter(([slot, id]) => equipped[Number(slot)] === id).map(([slot]) => Number(slot))), [pins, equipped]);

  function search() {
    setOffers(storedScanOffers());
    setSocketCost(storedSocketCost());
    const shardsBySlot = Object.fromEntries(Object.entries(equipped).map(([slotText, id]) => {
      const slot = Number(slotText);
      return [slot, {
        characteristics: enchantmentCharacteristics(slot, byId.get(id), enchantments[slot]),
        count: enchantments[slot]?.sockets.filter(socket => socket.shard).length ?? 0,
      }];
    }));
    setChanges(suggestUpgrades({
      level, equipped, enchantments, items, form, base, hpPercent, shardsBySlot, locked, excluded: new Set(excluded), prices,
      owned: id => (inventory[id] ?? 0) > 0,
    }, 15));
  }

  const shown = changes && [...changes].sort((a, b) => order === 'gain' ? b.gain - a.gain : valueForMoney(b) - valueForMoney(a));
  const worn = Object.entries(equipped).map(([slot, id]) => [Number(slot), id] as const);
  return (
    <section className="forge-card upgrade-panel" aria-label="Mejorar mi build">
      <header>
        <h3>Mejorar mi build</h3>
        <button type="button" className="button primary compact" disabled={!worn.length || !form.elements.length} onClick={search}>
          <TrendingUp size={14} /> {changes ? 'Volver a buscar' : 'Buscar mejoras'}
        </button>
      </header>
      <p className="hint">Parte de lo que llevas puesto y prueba cambiar <b>una pieza</b> cada vez, con tus objetivos y prioridades de arriba. Bloquea con <Lock size={11} className="inline-icon" /> lo que no quieras cambiar.</p>
      {worn.length > 0 && <div className="upgrade-locks" role="group" aria-label="Piezas bloqueadas">
        {worn.map(([slot, id]) => {
          const on = locked.has(slot);
          return <button key={slot} type="button" className="chip" aria-pressed={on} title={`${slotNames[slot]}: ${name(id)}${on ? ' · bloqueada' : ''}`}
            disabled={!onTogglePin} onClick={() => onTogglePin?.(slot, id)}>
            {on ? <Lock size={11} /> : <LockOpen size={11} />}<EquipmentIcon itemId={id} slot={slot} graphic={graphics.get(id)} />
          </button>;
        })}
      </div>}
      {shown && (shown.length === 0
        ? <p className="notice">Con estas condiciones no hay ningún cambio de una pieza que mejore tu build. Prueba a desbloquear piezas o a cambiar las prioridades.</p>
        : <>
          <div className="chip-row" role="group" aria-label="Ordenar mejoras">
            <button type="button" className="chip" aria-pressed={order === 'gain'} onClick={() => setOrder('gain')}>Más mejora</button>
            <button type="button" className="chip" aria-pressed={order === 'price'} onClick={() => setOrder('price')}>Mejor precio</button>
          </div>
          <label className="upgrade-socket-cost">
            Abrir o cambiar de color una ranura te cuesta
            <input type="number" min={0} step={10000} value={socketCost || ''} placeholder="0" onChange={event => { const value = Number(event.target.value); setSocketCost(value); saveSocketCost(value); }} />
            kamas
          </label>
          <ol className="upgrade-list">
            {shown.map(change => {
              const item = byId.get(change.to);
              const deltas = deltaLabels.filter(([key]) => change.delta[key] !== 0)
                .map(([key, label]) => ({ text: `${change.delta[key] > 0 ? '+' : ''}${fmt(change.delta[key])} ${label}`, bad: change.delta[key] < 0 }));
              return <li key={`${change.slot}-${change.to}`}>
                <EquipmentIcon itemId={change.to} slot={change.slot} graphic={graphics.get(change.to)} />
                <div>
                  <strong>{slotNames[change.slot]}: {name(change.to)}</strong>
                  <small>{change.from !== undefined ? `en vez de ${name(change.from)}` : 'ranura vacía'} · nv. {item?.level}
                    {item?.rarity === 'epic' ? ' · épico' : item?.rarity === 'relic' ? ' · reliquia' : ''}</small>
                  <span className="upgrade-deltas">{deltas.map(delta => <span key={delta.text} data-bad={delta.bad}>{delta.text}</span>)}</span>
                  <OfferList offers={offers[change.to] ?? []} wanted={!isSocketableSlot(change.slot, item?.no_shards) ? [] : enchantments[change.slot]?.sockets.map(socket => socket.color) ?? [4, 4, 4, 4]} socketCost={socketCost} />
                  {(change.lostShards > 0 || change.frees !== undefined) && <small className="upgrade-warn">
                    {change.lostShards > 0 && `Pierdes ${change.lostShards} engarces (se quedan en la pieza vieja). `}
                    {change.frees !== undefined && `Arma a dos manos: quita ${name(equipped[change.frees])}.`}
                  </small>}
                </div>
                <span className="upgrade-cost">{change.kamas === 0 ? 'La tienes' : change.kamas === null ? 'Sin precio' : kamasText(change.kamas)}</span>
                <button type="button" className="button secondary compact" disabled={busy} onClick={() => {
                  const pieces = { ...equipped, [change.slot]: change.to };
                  if (change.frees !== undefined) delete pieces[change.frees];
                  onApply(pieces);
                  setChanges(null);
                }}>Aplicar</button>
              </li>;
            })}
          </ol>
          <small className="hint">«Sin precio»: escanea el mercado (pestaña Mercado) o pasa el ratón por la pieza con el modo lector para ver su precio medio.</small>
        </>)}
    </section>
  );
}

/**
 * The offers read by the market scan for one piece, cheapest real cost first: price plus the
 * sockets still to open or recolour so it has the ones of the piece you wear.
 */
function OfferList({ offers, wanted, socketCost }: { offers: Parameters<typeof rankOffers>[0]; wanted: number[]; socketCost: number }) {
  if (!offers.length) return null;
  const ranked = rankOffers(offers, wanted, socketCost).slice(0, 3);
  return <ul className="upgrade-offers" aria-label="Ofertas del mercado">
    {ranked.map(offer => <li key={`${offer.kamas}-${offer.sockets.join()}`}>
      <span className="upgrade-offer-sockets">
        {offer.sockets.length
          ? offer.sockets.map((code, at) => <SocketShape key={at} color={Math.floor(code / 10)} size={16} full={code % 10 === 1} />)
          : <em>sin ranuras</em>}
      </span>
      <span>{kamasText(offer.kamas)}</span>
      <small>{!wanted.length ? '' : offer.missing === 0 ? 'tiene tus ranuras' : `faltan ${offer.missing}${socketCost ? ` → ${kamasText(offer.total)}` : ''}`}{offer.shards ? ` · ${offer.shards} con engarce` : ''}</small>
    </li>)}
  </ul>;
}
