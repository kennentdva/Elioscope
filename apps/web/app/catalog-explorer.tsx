'use client';

import { ArrowUpFromLine, Check, Compass, Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { EquipmentIcon, RunningJalato } from './armory';
import { WakfuCharacteristicIcon } from './wakfu-icons';
import { loadCatalogIndex, slotNames, type Catalog, type CatalogIndex, type IndexItem } from './builder-data';
import { seenWhen, type MarketInfo } from './market-scan-logic';
import { currency, fmt, formatCount } from './builder-logic';
import { usePersistedState } from './persisted-state';

const rarityLabel: Record<IndexItem['rarity'], string> = {
  ordinary: 'Estándar',
  relic: 'Reliquia',
  epic: 'Épico',
};

export function CatalogExplorer({
  workspaceLevel,
  activeCatalog,
  onPromote,
  onRemove,
  onExportCatalog,
  marketOf,
  manualPrices,
  onSetPrice,
}: {
  /** Price seen on the market scan: shown, and offered as the price to verify. */
  marketOf?: (id: number) => MarketInfo | undefined;
  manualPrices?: Record<number, number>;
  onSetPrice?: (itemId: number, kamas: number | null) => void;
  workspaceLevel: number;
  activeCatalog: Catalog | null;
  onPromote: (version: string, item: IndexItem, kamas: number | null) => void;
  onRemove: (itemId: number) => void;
  onExportCatalog: () => void;
}) {
  const [index, setIndex] = useState<CatalogIndex | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = usePersistedState('catalog.query', '');
  const [slot, setSlot] = usePersistedState('catalog.slot', 0);
  const [rarity, setRarity] = usePersistedState<'all' | IndexItem['rarity']>('catalog.rarity', 'all');
  const [maxLevel, setMaxLevel] = usePersistedState<number | null>('catalog.maxLevel', null, (v): v is number | null => v === null || typeof v === 'number');
  const [prices, setPrices] = useState<Record<number, string>>({});

  useEffect(() => {
    let active = true;
    loadCatalogIndex()
      .then(data => { if (active) setIndex(data); })
      .catch(() => {
        if (active) setError('El catálogo local no está disponible. Vuelve a abrir esta sección para reintentar.');
      });
    return () => { active = false; };
  }, []);

  const promotedMap = useMemo(() => {
    const map = new Map<number, number | null>();
    for (const candidate of activeCatalog?.candidates ?? []) {
      if (!map.has(candidate.item_id)) map.set(candidate.item_id, candidate.option.kamas);
    }
    return map;
  }, [activeCatalog]);

  const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');
  const indexed = useMemo(() => (index?.items ?? []).map(item => ({ item, norm: normalize(item.name) })), [index]);
  const normalizedQuery = normalize(query.trim());
  const matches = useMemo(() => indexed.filter(({ item, norm }) => {
    if (maxLevel !== null && item.level > maxLevel) return false;
    if (slot && !item.slot_ids.includes(slot)) return false;
    if (rarity !== 'all' && item.rarity !== rarity) return false;
    if (normalizedQuery && !norm.includes(normalizedQuery) && String(item.item_id) !== normalizedQuery) return false;
    return true;
  }).map(({ item }) => item), [indexed, maxLevel, slot, rarity, normalizedQuery]);

  const activeCount = promotedMap.size;

  return (
    <section className="panel explorer" aria-label="Explorador de catálogo real">
      <div className="section-heading">
        <div>
          <h2><Compass size={19} /> Explorador de equipo {index ? index.version : '1.94'}</h2>
          <p>
            {index
              ? `${formatCount(matches.length, 'pieza disponible', 'piezas disponibles')} de ${fmt(index.items.length)} revisables · ${formatCount(activeCount, 'pieza en tu catálogo', 'piezas en tu catálogo')}`
              : 'Cargando piezas del snapshot oficial…'}
          </p>
        </div>
        <div className="heading-actions">
          <button
            type="button"
            className="button secondary"
            onClick={onExportCatalog}
            disabled={!activeCatalog || !activeCatalog.candidates.length}
          >
            <ArrowUpFromLine size={15} /> Exportar catálogo revisado
          </button>
        </div>
      </div>

      <p className="callout explorer-note">
        El snapshot oficial no incluye condiciones de equipamiento ni precios de servidor. Al pulsar <strong>Verificar y añadir</strong> confirmas la pieza para tu optimizador local (sin condiciones adicionales) y puedes asignarle un precio en kamas.
      </p>

      <div className="explorer-filters">
        <label className="search">
          <Search size={17} />
          <input
            type="search"
            aria-label="Buscar en catálogo real"
            placeholder="Buscar equipo por nombre o ID"
            value={query}
            onChange={event => setQuery(event.target.value)}
          />
        </label>
        <select aria-label="Filtrar ranura en explorador" value={slot} onChange={event => setSlot(Number(event.target.value))}>
          <option value={0}>Todas las ranuras</option>
          {Object.entries(slotNames)
            .filter(([id]) => Number(id) <= 12)
            .map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <select aria-label="Filtrar rareza" value={rarity} onChange={event => setRarity(event.target.value as 'all' | IndexItem['rarity'])}>
          <option value="all">Todas las rarezas</option>
          <option value="ordinary">Estándar</option>
          <option value="relic">Reliquia</option>
          <option value="epic">Épico</option>
        </select>
        <div className="catalog-level-field">
        <label className="field inline-field">
          <span>Nv. máx.</span>
          <input
            type="number"
            min={1}
            max={999}
            aria-label="Nivel máximo en explorador"
            placeholder="Sin límite"
            value={maxLevel ?? ''}
            onChange={event => {
              if (event.target.value === '') { setMaxLevel(null); return; }
              const n = event.target.valueAsNumber;
              if (Number.isInteger(n)) setMaxLevel(Math.min(999, Math.max(1, n)));
            }}
          />
        </label>
        <button type="button" className="button ghost compact" onClick={() => setMaxLevel(workspaceLevel)}>Mi nivel</button>
        </div>
      </div>

      {error && <p className="empty" role="alert">{error}</p>}

      {!error && !index && (
        <div className="catalog-loading" role="status">
          <RunningJalato /> Cargando equipamiento…
        </div>
      )}

      {index && (
        <div className="item-list">
          {matches.slice(0, 60).map(item => {
            const added = promotedMap.has(item.item_id);
            const savedPrice = manualPrices?.[item.item_id] ?? promotedMap.get(item.item_id) ?? null;
            const market = marketOf?.(item.item_id);
            const fromMarket = prices[item.item_id] === undefined && !savedPrice && market !== undefined && market.at > 0;
            const draftPrice = prices[item.item_id] ?? (savedPrice ? String(savedPrice) : market ? String(market.kamas) : '');
            const commitDraftPrice = (rawText: string) => {
              if (!onSetPrice) return;
              const trimmed = rawText.trim();
              const parsed = trimmed ? Number(trimmed) : null;
              const kamas = parsed !== null && Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
              if (kamas !== savedPrice) onSetPrice(item.item_id, kamas);
            };
            const minRes = Math.min(...item.stats.resistance);
            const slotsLabel = item.slot_ids.map(id => slotNames[id] ?? `Ranura ${id}`).join(' / ');
            return (
              <div className="item explorer-item" key={item.item_id}>
                <div className="item-icon"><EquipmentIcon itemId={item.item_id} slot={item.slot_ids[0]} graphic={item.gfx_id} /></div>
                <div className="item-info">
                  <div className="item-title-row">
                    <strong>{item.name}</strong>
                    {item.rarity !== 'ordinary' && (
                      <span className={item.rarity === 'relic' ? 'tag rarity-relic' : 'tag rarity-epic'}>
                        {rarityLabel[item.rarity]}
                      </span>
                    )}
                    {added && <span className="tag"><Check size={12} /> En catálogo</span>}
                  </div>
                  <small>{slotsLabel} · Nv. {item.level}{savedPrice ? ` · ${currency(savedPrice)}` : ''}
                    {market && <> · mercado {currency(market.kamas)} <span className="muted">({seenWhen(market.at)})</span></>}</small>
                  <div className="item-stats">
                    {item.stats.ap !== 0 && <span><WakfuCharacteristicIcon code="AP" size={13} /> {item.stats.ap > 0 ? '+' : ''}{item.stats.ap} PA</span>}
                    {item.stats.mp !== 0 && <span><WakfuCharacteristicIcon code="MP" size={13} /> {item.stats.mp > 0 ? '+' : ''}{item.stats.mp} PM</span>}
                    {minRes !== 0 && <span><WakfuCharacteristicIcon code="RES_IN_PERCENT" size={13} /> {minRes > 0 ? '+' : ''}{minRes} res.</span>}
                    {item.stats.critical !== 0 && <span><WakfuCharacteristicIcon code="FEROCITY" size={13} /> {item.stats.critical > 0 ? '+' : ''}{item.stats.critical}% crítico</span>}
                  </div>
                  {item.passives && <small className="muted" title="Estos efectos no se suman a la ficha">Efectos no calculados: {item.passives.join(' · ')}</small>}
                </div>
                <div className="explorer-actions">
                  <label className="price-input">
                    <span>Precio (K)</span>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      placeholder="Sin precio"
                      aria-label={`Precio en kamas para ${item.name}`}
                      value={draftPrice}
                      onChange={event => setPrices(prev => ({ ...prev, [item.item_id]: event.target.value }))}
                      onBlur={event => commitDraftPrice(event.target.value)}
                      onKeyDown={event => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          commitDraftPrice(event.currentTarget.value);
                        }
                      }}
                    />
                    {fromMarket && <small className="muted">del mercado</small>}
                  </label>
                  <button
                    type="button"
                    className="button secondary compact"
                    onClick={() => {
                      const raw = draftPrice.trim();
                      const parsed = raw ? Number(raw) : null;
                      const kamas = parsed !== null && Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
                      onPromote(index.version, item, kamas);
                    }}
                  >
                    <Plus size={15} /> {added ? 'Actualizar' : 'Verificar y añadir'}
                  </button>
                  {added && (
                    <button
                      type="button"
                      className="icon-button"
                      title="Quitar del catálogo"
                      aria-label={`Quitar ${item.name} del catálogo`}
                      onClick={() => onRemove(item.item_id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {!matches.length && <p className="empty">No se encontraron piezas con estos filtros. Ajusta el nivel máximo o la búsqueda.</p>}
          {matches.length > 60 && (
            <p className="empty">Mostrando las primeras 60 piezas de {fmt(matches.length)}. Filtra por nombre, ranura o nivel para acotar.</p>
          )}
        </div>
      )}
    </section>
  );
}
