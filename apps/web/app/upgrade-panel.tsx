'use client';

import { Ban, Lock, LockOpen, ShoppingBag, TrendingUp } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { usePersistedState } from './persisted-state';
import { OfferList } from './market-offers';
import { compareOfferOptions, saveSocketCost, storedScanOffers, storedSocketCost, type ScanOffers } from './market-scan-logic';
import { EquipmentIcon } from './armory';
import { slotNames, type IndexItem, type PieceEnchantment } from './builder-data';
import { fmt } from './builder-logic';
import { CharacteristicList, PieceHoverCard, qualities, qualityStyle } from './equipment-forge';
import { NumberField } from './builder-controls';
import { WakfuCharacteristicIcon, WakfuElementIcon } from './wakfu-icons';
import { enchantmentCharacteristics, isSocketableSlot } from './enchantments-logic';
import { kamasText } from './set-forge-logic';
import { defaultUpgradeMinimums, preparationQuote, shortlistUpgrades, suggestUpgradesInBatches, upgradeSheets, type SheetGain, type Upgrade, type UpgradeForm, type UpgradeInput, type UpgradeMinimums } from './upgrade-logic';

const deltaLabels: [keyof SheetGain, string, string][] = [
  ['ap', 'PA', 'AP'], ['mp', 'PM', 'MP'], ['range', 'Alcance', 'RANGE'], ['wp', 'PW', 'WP'], ['critical', '% crít.', 'FEROCITY'], ['mastery', 'Dominio', 'DMG_IN_PERCENT'], ['resistance', 'Res. media', 'RES_IN_PERCENT'], ['hp', 'PdV', 'HP'],
];
const elements = [['fire', 'Fuego'], ['water', 'Agua'], ['earth', 'Tierra'], ['air', 'Aire']] as const;
const minimumFields = [['ap', 'PA mínimo', 30], ['mp', 'PM mínimo', 20], ['wp', 'PW mínimo', 30],
  ['range', 'Alcance mínimo', 20], ['resistance', 'Resistencia mínima por elemento (%)', 100],
  ['maxResistanceLoss', 'Pérdida máxima por elemento (puntos de %)', 100]] as const;
const shardCostKey = 'elioscope.upgrade-shard-cost';

/**
 * «Mejorar mi build»: direct replacements and epic/relic moves, with their combined cost and gains.
 */
export function UpgradePanel({ items, level, equipped, enchantments, form, budget, onBudget, base, hpPercent, pins, excluded, prices, inventory, name, graphics, busy, onApply, onTogglePin, onToggleExclude, onToggleMarketUnavailable, marketUnavailable = [] }: {
  items: IndexItem[];
  level: number;
  equipped: Record<number, number>;
  enchantments: Record<number, PieceEnchantment>;
  form: UpgradeForm;
  budget: number | null;
  onBudget: (value: number | null) => void;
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
  onToggleExclude?: (id: number) => void;
  onToggleMarketUnavailable?: (id: number) => void;
  marketUnavailable?: number[];
}) {
  const [result, setResult] = useState<{ changes: Upgrade[]; baseline: string; input: UpgradeInput } | null>(null);
  const [searching, setSearching] = useState(false);
  const [order, setOrder] = usePersistedState<'gain' | 'price'>('upgrade.order', 'price');
  const [offers, setOffers] = useState<ScanOffers>({});
  const [socketCost, setSocketCost] = useState<number | null>(null);
  const [shardCost, setShardCost] = useState<number | null>(null);
  const [minimumOverrides, setMinimumOverrides] = useState<Partial<UpgradeMinimums>>({});
  const [hoveredPiece, setHoveredPiece] = useState<{ itemId: number; slot: number; rect: { left: number; right: number; top: number; bottom: number } } | null>(null);
  const showHover = (itemId: number, slot: number, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setHoveredPiece({ itemId, slot, rect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom } });
  };
  useEffect(() => {
    setSocketCost(storedSocketCost());
    const saved = localStorage.getItem(shardCostKey);
    if (saved !== null && Number.isSafeInteger(Number(saved)) && Number(saved) >= 0) setShardCost(Number(saved));
  }, []);
  const byId = useMemo(() => new Map(items.map(item => [item.item_id, item])), [items]);
  const locked = useMemo(() => new Set(Object.entries(pins).filter(([slot, id]) => equipped[Number(slot)] === id).map(([slot]) => Number(slot))), [pins, equipped]);
  const required = useMemo(() => Object.fromEntries(
    Object.entries(pins).filter(([slot, id]) => equipped[Number(slot)] !== id).map(([slot, id]) => [Number(slot), id]),
  ) as Record<number, number>, [pins, equipped]);
  const shardsBySlot = useMemo(() => Object.fromEntries(Object.entries(equipped).map(([slotText, id]) => {
    const slot = Number(slotText);
    return [slot, { characteristics: enchantmentCharacteristics(slot, byId.get(id), enchantments[slot]), count: enchantments[slot]?.sockets.filter(socket => socket.shard).length ?? 0 }];
  })), [equipped, byId, enchantments]);
  const baseInput: UpgradeInput = useMemo(() => ({
    level, equipped, enchantments, items, form, base, hpPercent, shardsBySlot, locked, required, excluded: new Set(excluded), prices,
    owned: (id: number) => (inventory[id] ?? 0) > 0,
  }), [level, equipped, enchantments, items, form, base, hpPercent, shardsBySlot, locked, required, excluded, prices, inventory]);
  const minimums = useMemo(() => ({ ...defaultUpgradeMinimums(baseInput, byId), ...minimumOverrides }), [baseInput, byId, minimumOverrides]);
  const baseline = useMemo(() => JSON.stringify([equipped, [...locked], required, enchantments, form, level, base, hpPercent, excluded, budget, socketCost, shardCost, minimums, inventory]),
    [equipped, locked, required, enchantments, form, level, base, hpPercent, excluded, budget, socketCost, shardCost, minimums, inventory]);
  const changes = result?.baseline === baseline ? result.changes : null;

  async function search() {
    setSearching(true);
    const scanOffers = storedScanOffers();
    setOffers(scanOffers);
    try {
      const quotes = new Map<string, number | null>();
      const input: UpgradeInput = {
        ...baseInput,
        plans: { budget, minimums, cost: (slot, id) => {
          const key = `${slot}:${id}`;
          if (!quotes.has(key)) quotes.set(key, quote(slot, id, scanOffers).total);
          return quotes.get(key) ?? null;
        } },
      };
      const changes = await suggestUpgradesInBatches(input, 6);
      setResult({ changes, baseline, input });
    } finally {
      setSearching(false);
    }
  }

  function wanted(slot: number, itemId: number) {
    return isSocketableSlot(slot, byId.get(itemId)?.no_shards) ? enchantments[slot]?.sockets.map(socket => socket.color) ?? [4, 4, 4, 4] : [];
  }
  function quote(slot: number, id: number, observed: ScanOffers) {
    const sockets = wanted(slot, id);
    return preparationQuote(observed[id] ?? [], sockets, sockets.length ? shardsBySlot[slot]?.count ?? 0 : 0,
      { owned: baseInput.owned(id), socket: socketCost, shard: shardCost });
  }
  const shown = useMemo(
    () => (changes && result ? shortlistUpgrades(changes, budget, order === 'price').map(change => ({ change, sheets: upgradeSheets(result.input, change, byId) })) : null),
    [changes, result, budget, order, byId],
  );
  const viable = changes?.some(change => change.kamas !== null && (budget === null || change.kamas <= budget));
  const worn = Object.entries(equipped).map(([slot, id]) => [Number(slot), id] as const);
  return (
    <section className="forge-card upgrade-panel" aria-label="Mejorar mi build">
      <header>
        <h3>Mejorar mi build</h3>
        <button type="button" className="button primary compact" disabled={searching || !worn.length || !form.elements.length} onClick={search}>
          <TrendingUp size={14} /> {searching ? 'Buscando mejoras…' : result ? 'Volver a buscar' : 'Buscar mejoras'}
        </button>
      </header>
      <p className="hint">{budget !== null ? `Presupuesto: ${kamasText(budget)}` : 'Sin límite de kamas'} · Fija abajo lo que no quieras cambiar.</p>
      <fieldset className="upgrade-minimums">
        <legend>Mínimos y costes</legend>
        {minimumFields.map(([key, label, max]) => <NumberField key={key} label={label} value={minimums[key]} max={max}
          change={value => setMinimumOverrides(current => ({ ...current, [key]: value ?? 0 }))} />)}
        <NumberField label="Presupuesto para mejoras (K)" value={budget} max={999999999999} allowEmpty placeholder="Sin límite" change={onBudget} />
        <NumberField label="Abrir o recolorear una ranura (K)" value={socketCost} max={999999999999} allowEmpty placeholder="Sin valorar"
          change={value => { setSocketCost(value); saveSocketCost(value); }} />
        <NumberField label="Instalar un engarce equivalente (K)" value={shardCost} max={999999999999} allowEmpty placeholder="Sin valorar"
          change={value => { setShardCost(value); if (value === null) localStorage.removeItem(shardCostKey); else localStorage.setItem(shardCostKey, String(value)); }} />
      </fieldset>
      {Object.keys(required).length > 0 && (
        <p className="hint">
          Construyendo a partir de:{' '}
          {Object.entries(required).map(([slot, id], i) => (
            <span key={slot}>{i > 0 ? ' · ' : ''}<Lock size={11} className="inline-icon" /> <b>{name(id)}</b> ({slotNames[Number(slot)]})</span>
          ))}
        </p>
      )}
      {worn.length > 0 && <div className="upgrade-locks" role="group" aria-label="Piezas bloqueadas">
        {worn.map(([slot, id]) => {
          const on = locked.has(slot);
          return <button key={slot} type="button" className="chip" aria-pressed={on} title={`${slotNames[slot]}: ${name(id)}${on ? ' · bloqueada' : ''}`}
            disabled={!onTogglePin} onClick={() => onTogglePin?.(slot, id)}>
            {on ? <Lock size={11} /> : <LockOpen size={11} />}<EquipmentIcon itemId={id} slot={slot} graphic={graphics.get(id)} />
          </button>;
        })}
      </div>}
      {result && !changes && <p className="hint">La build o los filtros cambiaron. Vuelve a buscar para comparar con lo que llevas ahora.</p>}
      {changes && <p role="status" className="notice">{viable
        ? 'Encontré una mejora que cumple tus mínimos y tiene el coste completo dentro del presupuesto indicado.'
        : changes.length ? 'Hay mejoras que cumplen tus mínimos, pero ninguna tiene un coste completo confirmado dentro del presupuesto.'
          : 'No encontré una mejora que cumpla tus mínimos entre los cambios de una o dos piezas evaluados.'}</p>}
      {shown && (shown.length === 0
        ? null
        : <>
          <div className="chip-row" role="group" aria-label="Ordenar mejoras">
            <button type="button" className="chip" aria-pressed={order === 'gain'} onClick={() => setOrder('gain')}>Más mejora</button>
            <button type="button" className="chip" aria-pressed={order === 'price'} onClick={() => setOrder('price')}>Mejor precio</button>
          </div>
          <ol className="upgrade-list upgrade-plans">
            {shown.map(({ change, sheets }) => {
              const companion = change.companion;
              const slots = change.changedSlots;
              const multiple = slots.length > 1;
              const after = { ...sheets.after.totals, mastery: sheets.after.mastery,
                resistance: Math.round(sheets.after.resistance.reduce((a, b) => a + b, 0) / 4) } as SheetGain;
              const resistanceLoss = elements.flatMap(([element, label], index) => {
                const before = sheets.before.resistancePercent[index];
                const after = sheets.after.resistancePercent[index];
                return after < before ? [{ element, label, before, after }] : [];
              });
              const quotes = slots.flatMap(slot => {
                const id = change.pieces[slot];
                return id === undefined ? [] : [quote(slot, id, offers)];
              });
              const comparisons = slots.flatMap(slot => {
                const id = change.pieces[slot];
                if (id === undefined || baseInput.owned(id)) return [];
                const cmp = compareOfferOptions(offers[id] ?? [], wanted(slot, id), socketCost);
                return cmp.premium > 0 && cmp.ready && cmp.cheapest ? [{ slot, id, ...cmp }] : [];
              });
              const unidentifiedCount = quotes.filter(price => price.socketsPending && price.unidentified).length;
              const missingSockets = quotes.reduce((sum, price) => sum + (price.socketsPending && !price.unidentified ? price.missingSockets : 0), 0);
              const subtotal = quotes.reduce((sum, price) => sum + price.subtotal, 0);
              const priceStatus = change.kamas === null ? 'Coste por confirmar' : budget !== null && change.kamas > budget
                ? `Sobre presupuesto · faltan ${kamasText(change.kamas - budget)}`
                  : budget !== null ? `Quedan ${kamasText(budget - change.kamas)}` : 'Coste observado';
              return <li key={JSON.stringify(change.pieces)}>
                <div>
                  <div className="upgrade-head-row">
                    <strong>{multiple ? `Set completo · cambia ${slots.length} piezas` : `${slotNames[change.slot]}: ${name(change.to)}`}</strong>
                    <span className="upgrade-badge" data-kind={change.preparation ? 'prep' : 'ready'}>
                      {change.preparation ? 'Cumple tras preparar' : 'Cumple tal cual'}
                    </span>
                  </div>
                  <small>{priceStatus}</small>
                  {change.preparation && <small className="upgrade-prep">
                    Engarces mínimos:{' '}
                    {change.preparation.shards.map((shard, i) => {
                      const [elementKey, label] = elements[shard.element];
                      return <span key={`${shard.slot}-${shard.element}-${i}`}>{i > 0 ? ' · ' : ''}<WakfuElementIcon element={elementKey} size={12} /> {label} nv. {shard.level}</span>;
                    })}
                    {' '}· <b>{fmt(change.preparation.esquirlas)}</b> esquirlas.
                  </small>}
                  {companion && <small className="upgrade-companion">
                    {companion.rarity === 'epic' ? 'El épico pasa a' : 'La reliquia pasa a'} {slotNames[companion.slot]} con <b>{name(companion.to)}</b>
                    {companion.from !== undefined ? ` en vez de ${name(companion.from)}` : ' (ranura vacía)'}.
                  </small>}
                  <span className="upgrade-deltas" aria-label="Ficha resultante">{deltaLabels.map(([key, label, icon]) => <span key={key} data-bad={change.delta[key] < 0} title={`${label}: ${fmt((after[key] ?? 0) - change.delta[key])} → ${fmt(after[key] ?? 0)}`}>
                    <WakfuCharacteristicIcon code={icon} size={16} /> <b>{fmt(after[key] ?? 0)}</b> {label}{change.delta[key] !== 0 && <small> ({change.delta[key] > 0 ? '+' : ''}{fmt(change.delta[key])})</small>}
                  </span>)}</span>
                  {resistanceLoss.length > 0 && <small className="upgrade-warn">Pierdes resistencia: {resistanceLoss.map((loss, i) => (
                    <span key={loss.element}>{i > 0 ? ' · ' : ''}<WakfuElementIcon element={loss.element} size={13} /> {loss.label} {loss.before} % → {loss.after} %</span>
                  ))}.</small>}
                  <div className="upgrade-full-set" aria-label="Set completo resultante">
                    {Object.entries(change.pieces).sort((a, b) => Number(a[0]) - Number(b[0])).map(([slotKey, id]) => {
                      const pos = Number(slotKey);
                      const isNew = equipped[pos] !== id;
                      const item = byId.get(id);
                      return (
                        <span key={pos} className="upgrade-set-tile" data-changed={isNew} style={qualityStyle(item?.quality)}
                          onMouseEnter={e => showHover(id, pos, e.currentTarget)} onMouseLeave={() => setHoveredPiece(null)}>
                          <EquipmentIcon itemId={id} slot={pos} graphic={item?.gfx_id ?? graphics.get(id)} />
                        </span>
                      );
                    })}
                  </div>
                  <div className="upgrade-piece-pairs">{slots.map(slot => <div key={slot} className="upgrade-piece-pair">
                    {[equipped[slot], change.pieces[slot]].map((id, column) => {
                      const item = byId.get(id);
                      return <span key={column} className="upgrade-piece-label"
                        onMouseEnter={id !== undefined ? e => showHover(id, slot, e.currentTarget) : undefined}
                        onMouseLeave={() => setHoveredPiece(null)}>
                        <span className="item-frame" style={qualityStyle(item?.quality)}><EquipmentIcon itemId={id} slot={slot} graphic={item?.gfx_id ?? graphics.get(id)} /></span>
                        <span><small>{column ? 'Propuesta' : 'Actual'} · {slotNames[slot]}</small><b>{id !== undefined ? name(id) : 'Ranura vacía'}</b></span>
                        {column === 1 && id !== undefined && (onToggleMarketUnavailable || onToggleExclude) && (
                          <span className="upgrade-piece-tools">
                            {onToggleMarketUnavailable && (
                              <button type="button" className="icon-button" aria-pressed={marketUnavailable.includes(id)}
                                title={marketUnavailable.includes(id) ? 'Marcar como disponible en el mercado' : 'No está en el mercado'}
                                aria-label={`No está en el mercado: ${name(id)}`}
                                onClick={e => { e.stopPropagation(); onToggleMarketUnavailable(id); }}><ShoppingBag size={12} /></button>
                            )}
                            {onToggleExclude && (
                              <button type="button" className="icon-button" title="Descartar solo en esta build"
                                aria-label={`Descartar ${name(id)} de esta build`}
                                onClick={e => { e.stopPropagation(); onToggleExclude(id); }}><Ban size={12} /></button>
                            )}
                          </span>
                        )}
                      </span>;
                    })}
                  </div>)}</div>
                  <details className="upgrade-details"><summary>Estadísticas de las piezas y ofertas</summary>
                    <span className="upgrade-deltas" aria-label="Resistencias antes y después">{elements.map(([element, label], index) =>
                      <span key={element}><WakfuElementIcon element={element} size={13} /> {label} {sheets.before.resistancePercent[index]} % → {sheets.after.resistancePercent[index]} %</span>)}</span>
                    {slots.map(slot => <div className="upgrade-piece-pair" key={slot}>
                      {[equipped[slot], change.pieces[slot]].map((id, column) => {
                        const item = byId.get(id);
                        return <section key={column}><b>{id === undefined ? 'Ranura vacía' : name(id)}</b>
                          {item && <small>Nv. {item.level} · {qualities[item.quality ?? 0]?.label}</small>}
                          <CharacteristicList value={item?.characteristics} />
                          {column === 1 && id !== undefined && <>
                            <OfferList offers={offers[id] ?? []} wanted={wanted(slot, id)} socketCost={socketCost} comparePreparation />
                            {!offers[id]?.length && prices.has(id) && <small>Referencia sin oferta individual: {kamasText(prices.get(id)!)}</small>}
                          </>}
                        </section>;
                      })}
                    </div>)}
                  </details>
                  {(change.lostShards > 0 || change.frees !== undefined) && <small className="upgrade-warn">
                    {change.lostShards > 0 && `Pierdes ${change.lostShards} engarces (se quedan en la pieza vieja). `}
                    {change.frees !== undefined && `Arma a dos manos: quita ${name(equipped[change.frees])}.`}
                  </small>}
                  {comparisons.map(({ slot, id, ready, cheapest, premium, perSocket }) => (
                    <small key={slot} className="hint">
                      {multiple ? `${name(id)}: ` : ''}Lista en ranuras {kamasText(ready!.kamas)} · {cheapest!.unidentified ? 'Sin descubrir' : `Faltan ${cheapest!.missing}`} {kamasText(cheapest!.kamas)} (+{kamasText(premium)}{perSocket ? `, ~${kamasText(perSocket)}/ranura` : ''}).
                    </small>
                  ))}
                  {unidentifiedCount > 0 && <small className="upgrade-warn">{unidentifiedCount === 1 ? '1 pieza sin descubrir' : `${unidentifiedCount} piezas sin descubrir`} (coste de ranuras pendiente).</small>}
                  {missingSockets > 0 && <small className="upgrade-warn">{missingSockets} {missingSockets === 1 ? 'ranura pendiente' : 'ranuras pendientes'} sin valorar.</small>}
                  {quotes.some(price => price.socketsPending && !price.offer) && <small className="upgrade-warn">Confirma las ranuras de tus piezas en el inventario.</small>}
                  {quotes.some(price => price.shardsPending) && <small className="upgrade-warn">Falta valorar la instalación de engarces.</small>}
                </div>
                <span className="upgrade-cost">{change.kamas !== null ? kamasText(change.kamas) : subtotal > 0 ? `Subtotal: ${kamasText(subtotal)}` : 'Sin precio confirmado'}</span>
                <button type="button" className="button secondary compact" disabled={busy || searching} onClick={() => {
                  onApply(change.pieces);
                  setResult(null);
                }}>{companion ? 'Aplicar las dos' : multiple ? 'Aplicar conjunto' : 'Aplicar'}</button>
              </li>;
            })}
          </ol>
          <small className="hint">El total suma las ofertas individuales, las ranuras por preparar y los engarces a reinstalar.</small>
        </>)}
      {hoveredPiece && (() => {
        const item = byId.get(hoveredPiece.itemId);
        return item ? <PieceHoverCard item={item} slot={hoveredPiece.slot} graphic={graphics.get(item.item_id)}
          price={prices.get(item.item_id)} owned={inventory[item.item_id]} rect={hoveredPiece.rect} /> : null;
      })()}
    </section>
  );
}
