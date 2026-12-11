'use client';

import { usePersistedState } from './persisted-state';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCopy,
  ClipboardList,
  Coins,
  Hammer,
  Layers3,
  Package,
  Plus,
  Route,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { RunningJalato } from './armory';
import { OwnedInput, Stat } from './builder-controls';
import { loadEngine, loadProfessionsIndex, type ProfessionsIndex } from './builder-data';
import { fmt, formatCount } from './builder-logic';
import type { MissingBuildItem } from './build-code';
import {
  PROFESSIONS,
  applyCraftPlanToInventory,
  findInventoryOpportunities,
  findRecipesUsingItem,
  formatHarvestSource,
  formatMissingShoppingList,
  inventoryValue,
  mergePrices,
  parseResourcePaste,
  planCraftWithEngine,
  professionName,
  recommendLevelingRoute,
  searchProfessionItems,
  xpBandLabels,
  craftXpMultiplier,
  NO_CRAFT_BONUSES,
  type CraftBonuses,
  type CraftPlanOutput,
  type RecipeOpportunity,
  type RecipeProfit,
} from './professions-logic';
import { WakfuJobIcon } from './wakfu-icons';
import { jobsByLevel } from './job-window-logic';
import { ItemPicture } from './armory';
import { JobWindow } from './job-window';
import type { InventoryScope } from './characters-logic';

/** Kamas per unit the player types in; saved on blur or Enter, 0 clears it. */
function PriceInput({ label, value, onChange }: { label: string; value?: number; onChange: (kamas: number) => void }) {
  const [draft, setDraft] = useState(value ? String(value) : '');
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setDraft(value ? String(value) : ''); }, [focused, value]);
  const commit = () => {
    const kamas = Math.max(0, Math.round(Number(draft.replace(/[^0-9]/g, '')) || 0));
    if (kamas !== (value ?? 0)) onChange(kamas);
  };
  return (
    <label className="owned craft-price">
      <span>Precio</span>
      <input aria-label={label} inputMode="numeric" placeholder="₭/u" value={draft}
        onFocus={() => setFocused(true)}
        onBlur={() => { setFocused(false); commit(); }}
        onKeyDown={event => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur(); }}
        onChange={event => setDraft(event.target.value)} />
    </label>
  );
}

function ProfitLine({ profit }: { profit?: RecipeProfit }) {
  if (!profit) return null;
  if (profit.profit === null) {
    return <small className="craft-profit unknown">Sin precio de {profit.unpriced.length === 1 ? '1 objeto' : `${profit.unpriced.length} objetos`}: ponlo en «Mi stock» o en la receta</small>;
  }
  return (
    <small className="craft-profit" data-sign={Math.sign(profit.profit)}>
      Coste {fmt(profit.cost ?? 0)} ₭ · vale {fmt(profit.value ?? 0)} ₭ · {profit.profit >= 0 ? 'ganas' : 'pierdes'} {fmt(Math.abs(profit.profit))} ₭ por tanda
    </small>
  );
}

type SubView = 'opportunities' | 'route' | 'plan';

/** Craft XP bonuses, in one compact row. The total multiplier is shown at the end. */
function CraftBonusBar({ value, onChange }: { value: CraftBonuses; onChange: (next: CraftBonuses) => void }) {
  const total = craftXpMultiplier(value);
  return (
    <div className="craft-bonus-bar" aria-label="Bonos de XP de oficio">
      <label className="craft-bonus">
        <span>Gremio</span>
        <select value={value.guild} onChange={event => onChange({ ...value, guild: Number(event.target.value) })}>
          {[0, 5, 10, 15, 20].map(pct => <option key={pct} value={pct}>{pct} %</option>)}
        </select>
      </label>
      <label className="craft-bonus check"><input type="checkbox" checked={value.booster} onChange={event => onChange({ ...value, booster: event.target.checked })} /> Booster/VIP <small>×1,5</small></label>
      <label className="craft-bonus check"><input type="checkbox" checked={value.potion} onChange={event => onChange({ ...value, potion: event.target.checked })} /> Turbo Craft <small>×2</small></label>
      <label className="craft-bonus">
        <span>Otro</span>
        <input type="number" min={0} max={500} value={value.extra || ''} placeholder="0"
          onChange={event => onChange({ ...value, extra: Math.max(0, Math.min(500, Number(event.target.value) || 0)) })} />
        <small>%</small>
      </label>
      <b className="craft-bonus-total" title="Multiplicador total de la XP por receta">×{total.toLocaleString('es-CO', { maximumFractionDigits: 2 })}</b>
    </div>
  );
}

/** Job choice with the game's badges, gathering first, then crafting. */
function JobPicker({ value, onChange, jobLevels, allLabel }: {
  value: number;
  onChange: (jobId: number) => void;
  jobLevels: Record<number, number>;
  /** Adds a first choice with id 0 ("all jobs"). */
  allLabel?: string;
}) {
  return (
    <div className="job-picker" role="radiogroup" aria-label="Oficio">
      {allLabel && (
        <button type="button" role="radio" aria-checked={value === 0} className={value === 0 ? 'job-pick all active' : 'job-pick all'} onClick={() => onChange(0)}>
          {allLabel}
        </button>
      )}
      {(['harvest', 'craft'] as const).map(kind => (
        <span key={kind} className="job-picker-group">
          {jobsByLevel(PROFESSIONS.filter(job => job.kind === kind), jobLevels).map(job => {
            const label = `${job.name}${jobLevels[job.id] ? ` (Nv. ${jobLevels[job.id]})` : ''}`;
            return (
              <button key={job.id} type="button" role="radio" aria-checked={value === job.id} aria-label={label} title={label}
                className={value === job.id ? 'job-pick active' : 'job-pick'} onClick={() => onChange(job.id)}>
                <WakfuJobIcon jobId={job.id} size={28} />
                {jobLevels[job.id] ? <small>{jobLevels[job.id]}</small> : null}
              </button>
            );
          })}
        </span>
      ))}
    </div>
  );
}

function JobLevelInput({
  jobId,
  name,
  level,
  active,
  onChange,
  onSelect,
}: {
  jobId: number;
  name: string;
  level: number;
  active: boolean;
  onChange: (level: number) => void;
  onSelect: () => void;
}) {
  const [draft, setDraft] = useState(String(level));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(String(level));
  }, [focused, level]);

  return (
    <div className={active ? 'job-level-row active' : 'job-level-row'}>
      <button type="button" className="job-name-btn" onClick={onSelect} title={`Ver ruta para ${name}`}>
        <WakfuJobIcon jobId={jobId} size={22} /><span className="job-name-text">{name}</span>
      </button>
      <input
        type="number"
        aria-label={`Nivel de ${name}`}
        min={0}
        max={245}
        value={draft}
        onFocus={() => setFocused(true)}
        onChange={event => {
          const raw = event.target.value;
          setDraft(raw);
          const parsed = Number(raw);
          if (raw.trim() !== '' && Number.isInteger(parsed)) {
            onChange(Math.max(0, Math.min(245, parsed)));
          }
        }}
        onBlur={() => {
          setFocused(false);
          const parsed = Number(draft);
          const next = draft.trim() !== '' && Number.isFinite(parsed)
            ? Math.max(0, Math.min(245, Math.trunc(parsed)))
            : 0;
          onChange(next);
          setDraft(String(next));
        }}
      />
    </div>
  );
}

export function ProfessionsPanel({
  craftHandoff,
  jobLevels,
  inventory,
  onSetJobLevel,
  onSetAllJobLevels,
  onSetInventoryItem,
  onMergeInventory,
  onReplaceInventory,
  onStatus,
  knownPrices,
  craftPrices,
  onSetPrice,
  craftBonuses,
  onSetCraftBonuses,
  scope,
  onScope,
  hasCharacter,
  windowInventory,
}: {
  /** Stock in the chosen scope, for the window's «Recetas posibles» (editing stays on the character). */
  windowInventory?: Record<number, number>;
  /** Which stock counts as «tengo» (character, + bank, server, account). */
  scope?: InventoryScope;
  onScope?: (scope: InventoryScope) => void;
  hasCharacter?: boolean;
  craftBonuses?: CraftBonuses;
  onSetCraftBonuses?: (bonuses: CraftBonuses) => void;
  /** Prices from the Libro (trades) and the catalog, by item id. */
  knownPrices?: ReadonlyMap<number, number>;
  craftPrices?: Record<number, number>;
  onSetPrice?: (itemId: number, kamas: number) => void;
  craftHandoff?: { title: string; items: MissingBuildItem[] };
  jobLevels: Record<number, number>;
  inventory: Record<number, number>;
  onSetJobLevel: (jobId: number, level: number) => void;
  onSetAllJobLevels: (levels: Record<number, number>) => void;
  onSetInventoryItem: (itemId: number, quantity: number) => void;
  onMergeInventory: (updates: { itemId: number; quantity: number }[], mode: 'add' | 'replace') => Promise<void>;
  onReplaceInventory: (nextInventory: Record<number, number>) => Promise<void>;
  onStatus: (message: string) => void;
}) {
  const [index, setIndex] = useState<ProfessionsIndex | null>(null);
  const xpMultiplier = craftXpMultiplier(craftBonuses);
  const xpOf = (xp: number) => Math.round(xp * xpMultiplier);
  const xpUnit = xpMultiplier === 1 ? 'XP' : 'XP con bonos';
  const [loadError, setLoadError] = useState('');
  const [view, setView] = usePersistedState<SubView>('prof.view', 'opportunities', (v): v is SubView => v === 'opportunities' || v === 'route' || v === 'plan');
  // The game-like window first; the old tools (stock, routes, plan) one click away.
  const [mode, setMode] = usePersistedState<'window' | 'tools'>('prof.mode', 'window', (v): v is 'window' | 'tools' => v === 'window' || v === 'tools');
  // Missing pieces sent from the Constructor open the plan, over whatever view was saved.
  useEffect(() => {
    if (!craftHandoff) return;
    setView('plan');
    setMode('tools');
  }, [craftHandoff, setView, setMode]);

  // Stock search & paste
  const [resourceQuery, setResourceQuery] = usePersistedState('prof.resourceQuery', '');
  const [addQty, setAddQty] = useState('10');
  const [pasteText, setPasteText] = useState('');
  const [pasting, setPasting] = useState(false);
  const [inspectItemId, setInspectItemId] = useState<number | null>(null);

  // Opportunities filters
  const [oppJobId, setOppJobId] = usePersistedState('prof.oppJobId', 0);
  const [includeUpgrades, setIncludeUpgrades] = usePersistedState('prof.includeUpgrades', false);
  const [includeBlueprints, setIncludeBlueprints] = usePersistedState('prof.includeBlueprints', false);
  const [onlyOptimalXp, setOnlyOptimalXp] = usePersistedState('prof.onlyOptimalXp', false);
  const [sortBy, setSortBy] = usePersistedState<'xp' | 'profit'>('prof.sortBy', 'xp', (v): v is 'xp' | 'profit' => v === 'xp' || v === 'profit');
  const prices = useMemo(() => mergePrices(knownPrices ?? new Map(), craftPrices), [knownPrices, craftPrices]);
  const stockValue = useMemo(() => inventoryValue(inventory, prices), [inventory, prices]);
  const [ignoreLevels, setIgnoreLevels] = usePersistedState('prof.ignoreLevels', false);

  // Route controls
  const [routeJobId, setRouteJobId] = usePersistedState('prof.routeJobId', 78); // Joyero default
  const [routeFrom, setRouteFrom] = usePersistedState('prof.routeFrom', 1);
  const [routeTo, setRouteTo] = usePersistedState('prof.routeTo', 35);
  const [routeSort, setRouteSort] = usePersistedState<'comfort' | 'inventory' | 'xp'>('prof.routeSort', 'comfort', (v): v is 'comfort' | 'inventory' | 'xp' => v === 'comfort' || v === 'inventory' || v === 'xp');

  // WASM craft plan controls
  const [planQuery, setPlanQuery] = usePersistedState('prof.planQuery', '');
  const [planItemId, setPlanItemId] = usePersistedState<number | null>('prof.planItemId', null, (v): v is number | null => v === null || Number.isSafeInteger(v));
  const [planRecipeId, setPlanRecipeId] = useState<number | null>(null);
  const [planQuantity, setPlanQuantity] = useState('1');
  const [buyOverrides, setBuyOverrides] = useState<number[]>([]);
  const [planResult, setPlanResult] = useState<CraftPlanOutput | null>(null);
  // Shopping list: what the player already bought or gathered (ticked), per plan.
  const [gotten, setGotten] = useState<Set<number>>(() => new Set());
  useEffect(() => setGotten(new Set()), [planResult]);
  const [planError, setPlanError] = useState('');
  const [planning, setPlanning] = useState(false);
  const [applyingCraft, setApplyingCraft] = useState(false);

  useEffect(() => {
    let active = true;
    loadProfessionsIndex()
      .then(data => { if (active) setIndex(data); })
      .catch(error => {
        if (active) setLoadError(error instanceof Error ? error.message : 'No se pudo cargar el índice de oficios.');
      });
    return () => { active = false; };
  }, []);

  const itemMap = useMemo(
    () => new Map((index?.items ?? []).map(item => [item.id, item])),
    [index],
  );

  const craftableItems = useMemo(() => {
    if (!index) return [];
    const ids = new Set(index.recipes.map(recipe => recipe.result_id));
    return index.items.filter(item => ids.has(item.id));
  }, [index]);

  const configuredJobsCount = useMemo(
    () => PROFESSIONS.filter(job => (jobLevels[job.id] ?? 0) > 0).length,
    [jobLevels],
  );

  const ownedResources = useMemo(() => {
    if (!index) return [];
    return Object.entries(inventory)
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => ({
        id: Number(id),
        qty,
        name: itemMap.get(Number(id))?.name ?? `Objeto ${id}`,
        inRecipes: itemMap.has(Number(id)),
      }))
      .filter(entry => entry.inRecipes)
      .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name, 'es'));
  }, [index, inventory, itemMap]);

  const searchHits = useMemo(() => {
    if (!index || !resourceQuery.trim()) return [];
    return searchProfessionItems(index.items, resourceQuery, 12);
  }, [index, resourceQuery]);

  const pastePreview = useMemo(() => {
    if (!index || !pasteText.trim()) return null;
    return parseResourcePaste(pasteText, index.items);
  }, [index, pasteText]);

  const effectiveIgnoreLevels = ignoreLevels || configuredJobsCount === 0;

  const opportunities = useMemo(() => {
    if (!index) return { readyNow: [], almostReady: [], totalReady: 0, totalAlmostReady: 0 };
    return findInventoryOpportunities(index, jobLevels, inventory, {
      jobId: oppJobId,
      includeUpgrades,
      includeBlueprints,
      onlyOptimalXp,
      ignoreJobLevels: effectiveIgnoreLevels,
      limit: 25,
      prices,
      sortBy,
    });
  }, [index, jobLevels, inventory, oppJobId, includeUpgrades, includeBlueprints, onlyOptimalXp, effectiveIgnoreLevels, prices, sortBy]);

  const reverseUses = useMemo(() => {
    if (!index || inspectItemId === null) return [];
    return findRecipesUsingItem(index, inspectItemId, jobLevels, inventory, includeUpgrades, 30);
  }, [index, inspectItemId, jobLevels, inventory, includeUpgrades]);

  const levelingRoute = useMemo(() => {
    if (!index) return [];
    return recommendLevelingRoute(index, routeJobId, routeFrom, routeTo, inventory, {
      sort: routeSort,
      includeUpgrades,
      includeBlueprints,
      jobLevels,
      bracketSize: 15,
      perBracket: 5,
    });
  }, [index, routeJobId, routeFrom, routeTo, inventory, routeSort, includeUpgrades, includeBlueprints, jobLevels]);

  const planSearchHits = useMemo(() => {
    if (!planQuery.trim()) return [];
    return searchProfessionItems(craftableItems, planQuery, 10);
  }, [craftableItems, planQuery]);

  const planVariants = useMemo(() => {
    if (!index || planItemId === null) return [];
    return index.recipes
      .filter(recipe => recipe.result_id === planItemId)
      .sort((a, b) => Number(a.upgrade) - Number(b.upgrade) || a.level - b.level || a.id - b.id);
  }, [index, planItemId]);

  const craftableIds = useMemo(() => new Set(index?.recipes.map(recipe => recipe.result_id)), [index]);

  function selectPlanItem(itemId: number, quantity = 1) {
    setPlanItemId(itemId);
    setPlanQuantity(String(quantity));
    setPlanRecipeId(null);
    setBuyOverrides([]);
    setPlanQuery('');
  }

  useEffect(() => {
    if (!index || planItemId === null) {
      setPlanResult(null);
      setPlanError('');
      return;
    }
    const qty = Number(planQuantity);
    if (!Number.isInteger(qty) || qty < 1) {
      setPlanResult(null);
      setPlanError('Indica una cantidad entera positiva.');
      return;
    }
    let active = true;
    setPlanning(true);
    setPlanError('');
    loadEngine()
      .then(engine => {
        if (!active) return;
        const choices = planRecipeId ? { [planItemId]: planRecipeId } : {};
        const output = planCraftWithEngine(engine, index, planItemId, qty, inventory, buyOverrides, choices);
        setPlanResult(output);
      })
      .catch(error => {
        if (active) {
          setPlanResult(null);
          setPlanError(error instanceof Error ? error.message : String(error));
        }
      })
      .finally(() => {
        if (active) setPlanning(false);
      });
    return () => { active = false; };
  }, [index, planItemId, planRecipeId, planQuantity, inventory, buyOverrides]);

  function openPlanFor(entry: RecipeOpportunity, defaultBatches = 1) {
    setPlanItemId(entry.recipe.result_id);
    setPlanRecipeId(entry.recipe.id);
    setPlanQuantity(String(Math.max(1, defaultBatches * entry.recipe.result_qty)));
    setBuyOverrides([]);
    setView('plan');
  }

  function focusJobRoute(jobId: number) {
    const savedLevel = Math.max(1, jobLevels[jobId] ?? 1);
    setRouteJobId(jobId);
    setRouteFrom(savedLevel);
    setRouteTo(Math.min(245, savedLevel + 30));
    setView('route');
  }

  async function applyPaste(mode: 'add' | 'replace') {
    if (!pastePreview?.matched.length || pasting) return;
    setPasting(true);
    try {
      await onMergeInventory(
        pastePreview.matched.map(entry => ({ itemId: entry.itemId, quantity: entry.quantity })),
        mode,
      );
      setPasteText('');
      onStatus(
        `${formatCount(pastePreview.matched.length, 'recurso actualizado', 'recursos actualizados')} en tu stock local.`,
      );
    } finally {
      setPasting(false);
    }
  }

  if (loadError) {
    return (
      <section className="panel">
        <h2><Hammer size={19} /> Oficios y rutas de fabricación</h2>
        <p className="callout" role="alert">{loadError}</p>
      </section>
    );
  }

  if (!index) {
    return (
      <section className="panel catalog-loading" aria-busy="true">
        <RunningJalato />
        <span>Cargando 5.460 recetas y recursos de Wakfu 1.94…</span>
      </section>
    );
  }

  return (
    <div className="section-stack professions-view">
      <div className="stat-strip">
        <Stat
          icon={<Hammer size={15} />}
          label="Oficios activos"
          value={`${configuredJobsCount} / ${PROFESSIONS.length}`}
          detail={`Parche ${index.version}`}
        />
        <Stat
          icon={<Package size={15} />}
          label="Recursos en stock"
          value={fmt(ownedResources.length)}
          detail={`De ${fmt(index.items.length)} materiales`}
        />
        <Stat
          icon={<Coins size={15} />}
          label="Valor del stock"
          value={`${fmt(stockValue.total)} ₭`}
          detail={stockValue.unpriced ? `${fmt(stockValue.unpriced)} recursos sin precio` : 'Con tus precios'}
        />
        <Stat
          icon={<CheckCircle2 size={15} />}
          label="Fabricables YA"
          value={fmt(opportunities.totalReady)}
          detail={effectiveIgnoreLevels ? 'Sin filtrar por nivel' : 'Según tus niveles'}
        />
        <Stat
          icon={<Package size={15} />}
          label="Casi completas"
          value={fmt(opportunities.totalAlmostReady)}
          detail="Faltan 1–2 recursos"
        />
      </div>

      <div className="prof-mode" role="tablist" aria-label="Oficios">
        <button type="button" role="tab" aria-selected={mode === 'window'} className={mode === 'window' ? 'tab active' : 'tab'} onClick={() => setMode('window')}>
          <Hammer size={14} /> Ventana de oficios</button>
        <button type="button" role="tab" aria-selected={mode === 'tools'} className={mode === 'tools' ? 'tab active' : 'tab'} onClick={() => setMode('tools')}>
          <Route size={14} /> Stock, rutas y plan</button>
      </div>

      {mode === 'window' ? (
        <JobWindow index={index} jobLevels={jobLevels} inventory={windowInventory ?? inventory} bonuses={craftBonuses}
          onSetJobLevel={onSetJobLevel} scope={scope} onScope={onScope} hasCharacter={hasCharacter}
          onInspect={id => { setInspectItemId(id); setView('opportunities'); setMode('tools'); }}
          bonusSlot={onSetCraftBonuses ? <div className="jw-bonus"><CraftBonusBar value={craftBonuses ?? NO_CRAFT_BONUSES} onChange={onSetCraftBonuses} /></div> : undefined} />
      ) : (
      <div className="columns professions-columns">
        <div className="professions-sidebar">
          <section className="panel">
            <div className="section-heading">
              <div>
                <h2><Hammer size={19} /> Mis niveles de oficio</h2>
                <p>Pulsa un oficio para ver su ruta de leveo.</p>
              </div>
              {configuredJobsCount === 0 && (
                <button
                  type="button"
                  className="button ghost compact"
                  onClick={() => {
                    const starter: Record<number, number> = {};
                    for (const job of PROFESSIONS) starter[job.id] = 1;
                    onSetAllJobLevels(starter);
                  }}
                >
                  Todos a Nv. 1
                </button>
              )}
            </div>
            {([['harvest', 'Recolección'], ['craft', 'Fabricación']] as const).map(([kind, label]) => (
              <div key={kind} className="job-levels-group">
                <h3>{label}</h3>
                <div className="job-levels-grid">
                  {PROFESSIONS.filter(job => job.kind === kind).map(job => (
                    <JobLevelInput
                      key={job.id}
                      jobId={job.id}
                      name={job.name}
                      level={jobLevels[job.id] ?? 0}
                      active={view === 'route' && routeJobId === job.id}
                      onChange={level => onSetJobLevel(job.id, level)}
                      onSelect={() => focusJobRoute(job.id)}
                    />
                  ))}
                </div>
              </div>
            ))}
            {onSetCraftBonuses && (
              <div className="job-levels-group">
                <h3>Bonos de XP</h3>
                <CraftBonusBar value={craftBonuses ?? NO_CRAFT_BONUSES} onChange={onSetCraftBonuses} />
              </div>
            )}
          </section>

          <section className="panel">
            <div className="section-heading">
              <div>
                <h2><Package size={19} /> Mi stock de recursos</h2>
                <p>El mismo inventario que el resto de la app.</p>
              </div>
            </div>
            <div className="resource-add-row">
              <label className="search">
                <Search size={16} />
                <input
                  type="search"
                  aria-label="Buscar recurso para añadir al stock"
                  placeholder="Ej. Madera de fresno, Trigo, Hierro…"
                  value={resourceQuery}
                  onChange={event => setResourceQuery(event.target.value)}
                />
              </label>
              <label className="field inline-qty">
                <span>Uds.</span>
                <input
                  type="number"
                  aria-label="Cantidad a añadir"
                  min={1}
                  max={999999}
                  value={addQty}
                  onChange={event => setAddQty(event.target.value)}
                />
              </label>
            </div>

            {searchHits.length > 0 && (
              <div className="item-list compact-list">
                {searchHits.map(item => {
                  const qty = Math.max(1, Math.trunc(Number(addQty) || 1));
                  const current = inventory[item.id] ?? 0;
                  return (
                    <div className="result-item" key={item.id}>
                      <div>
                        <strong className="with-icon"><ItemPicture gfxId={item.gfx_id} size={28} />{item.name}</strong>
                        <small>
                          ID {item.id}
                          {item.harvest ? ` · Recolectable: ${formatHarvestSource(item.harvest)}` : ''}
                          {current > 0 ? ` · Tienes ${fmt(current)}` : ''}
                        </small>
                      </div>
                      <div className="inline-actions">
                        <button
                          type="button"
                          className="button secondary compact"
                          onClick={() => {
                            onSetInventoryItem(item.id, current + qty);
                            setResourceQuery('');
                            onStatus(`+${fmt(qty)} ${item.name} añadido a tu stock.`);
                          }}
                        >
                          <Plus size={14} /> +{fmt(qty)}
                        </button>
                        <button
                          type="button"
                          className="button ghost compact"
                          onClick={() => {
                            setInspectItemId(item.id);
                            setView('opportunities');
                          }}
                        >
                          Usos
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <details className="aptitudes paste-details">
              <summary>
                <span className="aptitudes-title"><ClipboardList size={14} /> Pegar lista o JSON de recursos</span>
                <span className="aptitudes-summary">Ej. «50 Madera de fresno» o «Trigo x120»</span>
              </summary>
              <div className="paste-body">
                <textarea
                  rows={4}
                  className="log-textarea"
                  aria-label="Lista de recursos o JSON"
                  placeholder={'50 Madera de fresno\nTrigo x120\nMineral de hierro: 40\n{"1846": 25}'}
                  value={pasteText}
                  onChange={event => setPasteText(event.target.value)}
                />
                {pastePreview && (
                  <p className="paste-feedback">
                    {formatCount(pastePreview.matched.length, 'recurso reconocido', 'recursos reconocidos')}
                    {pastePreview.unmatched.length > 0
                      ? ` · ${formatCount(pastePreview.unmatched.length, 'línea sin coincidencia', 'líneas sin coincidencia')}: ${pastePreview.unmatched.slice(0, 3).join(', ')}`
                      : ''}
                  </p>
                )}
                <div className="ledger-actions">
                  <button
                    type="button"
                    className="button primary compact"
                    disabled={pasting || !pastePreview?.matched.length}
                    onClick={() => void applyPaste('add')}
                  >
                    Sumar al stock
                  </button>
                  <button
                    type="button"
                    className="button secondary compact"
                    disabled={pasting || !pastePreview?.matched.length}
                    onClick={() => void applyPaste('replace')}
                  >
                    Fijar cantidades
                  </button>
                </div>
              </div>
            </details>

            {ownedResources.length > 0 ? (
              <div className="item-list owned-resources-list">
                {ownedResources.slice(0, 60).map(entry => (
                  <div className="result-item" key={entry.id}>
                    <div>
                      <strong className="with-icon"><ItemPicture gfxId={itemMap.get(entry.id)?.gfx_id} size={28} />{entry.name}</strong>
                      <small>ID {entry.id}</small>
                    </div>
                    <div className="inline-actions">
                      <OwnedInput
                        label={`Stock de ${entry.name}`}
                        value={entry.qty}
                        max={999999}
                        change={next => onSetInventoryItem(entry.id, next)}
                      />
                      {onSetPrice && <PriceInput label={`Precio de ${entry.name}`} value={prices.get(entry.id)} onChange={kamas => onSetPrice(entry.id, kamas)} />}
                      <button
                        type="button"
                        className="button ghost compact"
                        title="Ver en qué recetas y oficios sirve este recurso"
                        onClick={() => {
                          setInspectItemId(entry.id);
                          setView('opportunities');
                        }}
                      >
                        ¿Usos?
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Quitar ${entry.name} del stock`}
                        onClick={() => onSetInventoryItem(entry.id, 0)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
                {ownedResources.length > 60 && (
                  <p className="empty">Mostrando los 60 recursos con mayor cantidad. Usa el buscador superior para editar otros.</p>
                )}
              </div>
            ) : (
              <p className="empty">Añade arriba los recursos que tienes en bolsa o cofre para descubrir qué oficios puedes subir ya.</p>
            )}
          </section>
        </div>

        <section className="panel professions-main">
          <div className="subtabs" role="tablist" aria-label="Vistas de oficios">
            <button
              type="button"
              role="tab"
              aria-selected={view === 'opportunities'}
              className={view === 'opportunities' ? 'tab active' : 'tab'}
              onClick={() => setView('opportunities')}
            >
              <Package size={14} /> <span>Aprovechar mi stock</span>
              {opportunities.totalReady > 0 && <span className="tab-badge">{opportunities.totalReady}</span>}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'route'}
              className={view === 'route' ? 'tab active' : 'tab'}
              onClick={() => setView('route')}
            >
              <Route size={14} /> <span>Ruta más cómoda</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'plan'}
              className={view === 'plan' ? 'tab active' : 'tab'}
              onClick={() => setView('plan')}
            >
              <Layers3 size={14} /> <span>Plan paso a paso</span>
            </button>
          </div>

          {view === 'opportunities' && (
            <div className="section-stack">
              <div className="prof-filters">
                <div className="field">
                  <span>Oficio{oppJobId ? `: ${professionName(oppJobId)}` : ''}</span>
                  <JobPicker value={oppJobId} onChange={setOppJobId} jobLevels={jobLevels} allLabel="Todos" />
                </div>
                <label className="check-row">
                  <input type="checkbox" checked={onlyOptimalXp} onChange={event => setOnlyOptimalXp(event.target.checked)} />
                  <span>Solo XP completa (receta hasta 20 nv. por debajo)</span>
                </label>
                <label className="check-row">
                  <input type="checkbox" checked={includeUpgrades} onChange={event => setIncludeUpgrades(event.target.checked)} />
                  <span>Incluir mejoras de rareza</span>
                </label>
                <label className="check-row">
                  <input type="checkbox" checked={includeBlueprints} onChange={event => setIncludeBlueprints(event.target.checked)} />
                  <span>Incluir recetas con plano</span>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={effectiveIgnoreLevels}
                    disabled={configuredJobsCount === 0}
                    onChange={event => setIgnoreLevels(event.target.checked)}
                  />
                  <span>Mostrar todos los niveles</span>
                </label>
              </div>

              {configuredJobsCount === 0 && (
                <p className="callout">
                  Aún no indicaste tus niveles de oficio a la izquierda; estamos mostrando coincidencias sin filtrar por nivel. Registra tus niveles para ver la franja de XP óptima.
                </p>
              )}

              {inspectItemId !== null && (
                <div className="combat-subsection reverse-box">
                  <div className="section-heading">
                    <div>
                      <h3>¿Dónde aprovechar «{itemMap.get(inspectItemId)?.name ?? `Objeto ${inspectItemId}`}»?</h3>
                      <p>
                        {formatCount(reverseUses.length, 'receta encontrada', 'recetas encontradas')}
                        {inventory[inspectItemId] ? ` · Tienes ${fmt(inventory[inspectItemId])} uds.` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="Cerrar inspección de recurso"
                      onClick={() => setInspectItemId(null)}
                    >
                      <X size={15} />
                    </button>
                  </div>
                  {reverseUses.length > 0 ? (
                    <div className="item-list compact-list">
                      {reverseUses.slice(0, 15).map(entry => (
                        <div className="result-item" key={entry.recipe.id}>
                          <div>
                            <strong className="with-icon"><ItemPicture gfxId={entry.resultGfxId} size={28} />{entry.resultName}</strong>
                            <small>
                              <WakfuJobIcon jobId={entry.recipe.job_id} size={16} /> {entry.jobName} Nv. {entry.recipe.level} · Usa {fmt(entry.usedQuantity)} ud. · {fmt(xpOf(entry.recipe.xp))} {xpUnit}
                              {' · '}{Math.round(entry.coverage * 100)}% stock
                            </small>
                          </div>
                          <div className="inline-actions">
                            <span className={entry.xpBand === 'optimal' ? 'tag' : 'tag quote'}>
                              {entry.unlocked ? xpBandLabels[entry.xpBand] : `Req. Nv. ${entry.recipe.level}`}
                            </span>
                            <button
                              type="button"
                              className="button ghost compact"
                              onClick={() => openPlanFor(entry, Math.max(1, entry.craftableBatches))}
                            >
                              Planificar
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="empty">Ninguna receta base usa este recurso (prueba activar «Incluir mejoras»).</p>
                  )}
                </div>
              )}

              <div className="combat-subsection">
                <div className="craft-head">
                  <h3>Puedes fabricar YA ({fmt(opportunities.totalReady)})</h3>
                  <div className="chip-row" role="group" aria-label="Ordenar recetas">
                    <button type="button" className="chip" aria-pressed={sortBy === 'xp'} onClick={() => setSortBy('xp')}>Más XP</button>
                    <button type="button" className="chip" aria-pressed={sortBy === 'profit'} onClick={() => setSortBy('profit')}><Coins size={13} /> Más kamas</button>
                  </div>
                </div>
                {opportunities.readyNow.length > 0 ? (
                  <div className="item-list">
                    {opportunities.readyNow.map(entry => (
                      <div className="result-item" key={entry.recipe.id}>
                        <div>
                          <strong className="with-icon"><ItemPicture gfxId={entry.resultGfxId} size={28} />{entry.resultName}</strong>
                          <small>
                            <WakfuJobIcon jobId={entry.recipe.job_id} size={16} /> {entry.jobName} · Nv. {entry.recipe.level} · {formatCount(entry.craftableBatches, 'tanda lista', 'tandas listas')} ·{' '}
                            +{fmt(xpOf(entry.potentialXpNow))} {xpUnit} ({fmt(xpOf(entry.recipe.xp))}/craft) · {formatCount(entry.ingredientCount, 'ingrediente', 'ingredientes')}
                          </small>
                          <ProfitLine profit={entry.profit} />
                        </div>
                        <div className="inline-actions">
                          {onSetPrice && <PriceInput label={`Precio de venta de ${entry.resultName}`} value={prices.get(entry.recipe.result_id)}
                            onChange={kamas => onSetPrice(entry.recipe.result_id, kamas)} />}
                          {entry.recipe.blueprint && <span className="tag quote">Requiere plano</span>}
                          <span className={entry.xpBand === 'optimal' ? 'tag' : 'tag quote'}>
                            {xpBandLabels[entry.xpBand]}
                          </span>
                          <button
                            type="button"
                            className="button secondary compact"
                            onClick={() => openPlanFor(entry, entry.craftableBatches)}
                          >
                            Planificar <ArrowRight size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="empty">
                    {ownedResources.length === 0
                      ? 'Añade recursos en «Mi stock de recursos» para descubrir recetas listas al instante.'
                      : 'Ninguna receta está al 100% con estos filtros. Revisa «Te falta muy poco» abajo o activa «Mostrar todos los niveles».'}
                  </p>
                )}
              </div>

              <div className="combat-subsection">
                <h3>Te falta muy poco ({fmt(opportunities.totalAlmostReady)})</h3>
                {opportunities.almostReady.length > 0 ? (
                  <div className="item-list">
                    {opportunities.almostReady.map(entry => (
                      <div className="result-item" key={entry.recipe.id}>
                        <div>
                          <strong className="with-icon"><ItemPicture gfxId={entry.resultGfxId} size={28} />{entry.resultName}</strong>
                          <small>
                            <WakfuJobIcon jobId={entry.recipe.job_id} size={16} /> {entry.jobName} · Nv. {entry.recipe.level} · {Math.round(entry.coverage * 100)}% cubierto · {fmt(xpOf(entry.recipe.xp))} {xpUnit}
                          </small>
                          <small className="missing-line">
                            Falta: {entry.missing.map(m => `${fmt(m.missing)} ${m.name}${m.harvest ? ` (${formatHarvestSource(m.harvest)})` : ''}`).join(' · ')}
                          </small>
                        </div>
                        <div className="inline-actions">
                          {entry.recipe.blueprint && <span className="tag quote">Plano</span>}
                          <span className="tag quote">{xpBandLabels[entry.xpBand]}</span>
                          <button
                            type="button"
                            className="button ghost compact"
                            onClick={() => openPlanFor(entry, 1)}
                          >
                            Planificar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="empty">Recetas con al menos el 40 % de materiales y solo 1 o 2 ingredientes por conseguir.</p>
                )}
              </div>
            </div>
          )}

          {view === 'route' && (
            <div className="section-stack">
              <div className="route-controls">
                <div className="field">
                  <span>Oficio: {professionName(routeJobId)}</span>
                  <JobPicker
                    value={routeJobId}
                    jobLevels={jobLevels}
                    onChange={id => {
                      setRouteJobId(id);
                      const lvl = Math.max(1, jobLevels[id] ?? 1);
                      setRouteFrom(lvl);
                      setRouteTo(Math.min(245, lvl + 30));
                    }}
                  />
                </div>
                <label className="field">
                  <span>Desde nivel</span>
                  <input
                    type="number"
                    min={1}
                    max={245}
                    value={routeFrom}
                    onChange={event => {
                      const v = Math.max(1, Math.min(245, Math.trunc(Number(event.target.value) || 1)));
                      setRouteFrom(v);
                      if (routeTo < v) setRouteTo(Math.min(245, v + 15));
                    }}
                  />
                </label>
                <label className="field">
                  <span>Hasta nivel</span>
                  <input
                    type="number"
                    min={routeFrom}
                    max={245}
                    value={routeTo}
                    onChange={event => setRouteTo(Math.max(routeFrom, Math.min(245, Math.trunc(Number(event.target.value) || routeFrom))))}
                  />
                </label>
                <label className="field">
                  <span>Priorizar</span>
                  <select value={routeSort} onChange={event => setRouteSort(event.target.value as typeof routeSort)}>
                    <option value="comfort">Más cómoda (stock + simple + XP)</option>
                    <option value="inventory">Aprovechar mi inventario</option>
                    <option value="xp">Máxima XP por craft</option>
                  </select>
                </label>
              </div>
              <div className="prof-filters">
                <label className="check-row">
                  <input type="checkbox" checked={includeUpgrades} onChange={event => setIncludeUpgrades(event.target.checked)} />
                  <span>Incluir recetas de mejora de rareza</span>
                </label>
                <label className="check-row">
                  <input type="checkbox" checked={includeBlueprints} onChange={event => setIncludeBlueprints(event.target.checked)} />
                  <span>Incluir recetas con plano</span>
                </label>
              </div>

              {levelingRoute.length > 0 ? (
                levelingRoute.map(bracket => (
                  <div className="combat-subsection" key={`${bracket.fromLevel}-${bracket.toLevel}`}>
                    <h3><WakfuJobIcon jobId={routeJobId} size={20} /> Tramo Nv. {bracket.fromLevel} → {bracket.toLevel} · {professionName(routeJobId)}</h3>
                    <div className="item-list">
                      {bracket.recipes.map(entry => (
                        <div className="result-item" key={entry.recipe.id}>
                          <div>
                            <strong className="with-icon"><ItemPicture gfxId={entry.resultGfxId} size={28} />{entry.resultName}</strong>
                            <small>
                              Receta Nv. {entry.recipe.level} · {fmt(xpOf(entry.recipe.xp))} {xpUnit} ·{' '}
                              {formatCount(entry.ingredientCount, 'ingrediente', 'ingredientes')} ({fmt(entry.totalUnits)} uds.) ·{' '}
                              {entry.depth === 0 ? 'Directa (sin sub-crafts)' : `Cadena nivel ${entry.depth}`}
                              {entry.harvestableCount > 0 ? ` · ${entry.harvestableCount}/${entry.ingredientCount} recolectables` : ''}
                            </small>
                          </div>
                          <div className="inline-actions">
                            {entry.recipe.blueprint && <span className="tag quote">Requiere plano</span>}
                            <span className={entry.craftableBatches > 0 ? 'tag' : 'tag quote'}>
                              {entry.craftableBatches > 0
                                ? `×${fmt(entry.craftableBatches)} ya`
                                : `${Math.round(entry.coverage * 100)}% stock`}
                            </span>
                            <button
                              type="button"
                              className="button secondary compact"
                              onClick={() => openPlanFor(entry, Math.max(1, entry.craftableBatches))}
                            >
                              Planificar
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              ) : (
                <p className="empty">No se encontraron recetas con XP para {professionName(routeJobId)} en ese rango de nivel.</p>
              )}
            </div>
          )}

          {view === 'plan' && (
            <div className="section-stack">
              {craftHandoff && (
                <section aria-label="Faltantes del conjunto" className="section-stack">
                  <h3>Faltantes de {craftHandoff.title || 'tu conjunto'}</h3>
                  <p className="hint">Elige una pieza para calcular sus ingredientes con tu stock actual.</p>
                  <ul>
                    {craftHandoff.items.map(({ itemId, quantity }) => (
                      <li key={itemId}>
                        {quantity} × {itemMap.get(itemId)?.name ?? `Objeto ${itemId}`}{' '}
                        {craftableIds.has(itemId)
                          ? <button type="button" className="button secondary compact" onClick={() => selectPlanItem(itemId, quantity)}>Planificar</button>
                          : <small>Sin receta en el catálogo</small>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <div className="resource-add-row">
                <label className="search">
                  <Search size={16} />
                  <input
                    type="search"
                    aria-label="Buscar objeto fabricable para planificar"
                    placeholder="Busca cualquier receta (ej. Amuleto de Jalató Real, Panpío…)"
                    value={planQuery}
                    onChange={event => setPlanQuery(event.target.value)}
                  />
                </label>
                <label className="field inline-qty">
                  <span>Cantidad</span>
                  <input
                    type="number"
                    aria-label="Cantidad a fabricar"
                    min={1}
                    max={9999}
                    value={planQuantity}
                    onChange={event => setPlanQuantity(event.target.value)}
                  />
                </label>
              </div>

              {planSearchHits.length > 0 && (
                <div className="item-list compact-list">
                  {planSearchHits.map(item => (
                    <div className="result-item" key={item.id}>
                      <div>
                        <strong className="with-icon"><ItemPicture gfxId={item.gfx_id} size={28} />{item.name}</strong>
                        <small>ID {item.id} · Nv. {item.level}</small>
                      </div>
                      <button
                        type="button"
                        className="button secondary compact"
                        onClick={() => selectPlanItem(item.id, Number(planQuantity) || 1)}
                      >
                        Elegir
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {planItemId !== null && (
                <div className="plan-header-row">
                  <div>
                    <strong className="with-icon"><ItemPicture gfxId={itemMap.get(planItemId)?.gfx_id} size={32} />{itemMap.get(planItemId)?.name ?? `Objeto ${planItemId}`}</strong>
                    <small>Cálculo en vivo con el núcleo WASM usando tu stock actual (sin modificarlo).</small>
                  </div>
                  {planVariants.length > 1 && (
                    <label className="field">
                      <span>Variante de receta</span>
                      <select
                        value={planRecipeId ?? ''}
                        onChange={event => setPlanRecipeId(event.target.value ? Number(event.target.value) : null)}
                      >
                        <option value="">Automática (base más baja)</option>
                        {planVariants.map(variant => (
                          <option key={variant.id} value={variant.id}>
                            <WakfuJobIcon jobId={variant.job_id} size={16} /> {professionName(variant.job_id)} Nv. {variant.level}{variant.upgrade ? ' (mejora)' : ''} · #{variant.id}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              )}

              {planError && <p className="callout" role="alert">{planError}</p>}
              {planning && <p className="empty">Calculando árbol de fabricación…</p>}

              {planResult && (
                <>
                  <div className="combat-subsection">
                    <h3>Orden de fabricación ({formatCount(planResult.steps.length, 'paso', 'pasos')})</h3>
                    {planResult.steps.length > 0 ? (
                      <ol className="item-list">
                        {planResult.steps.map((step, idx) => {
                          const isIntermediate = step.item_id !== planItemId;
                          return (
                            <li className="result-item" key={`${step.recipe_id}-${idx}`}>
                              <div>
                                <strong className="with-icon">{idx + 1}. <ItemPicture gfxId={itemMap.get(step.item_id)?.gfx_id} size={28} />{step.item_name}</strong>
                                <small>
                                  {step.job_name} Nv. {step.level} · {formatCount(step.batches, 'tanda', 'tandas')} → {fmt(step.produced)} uds.
                                </small>
                              </div>
                              {isIntermediate && (
                                <button
                                  type="button"
                                  className="button ghost compact"
                                  onClick={() => setBuyOverrides(prev => [...new Set([...prev, step.item_id])])}
                                >
                                  Comprar en vez de fabricar
                                </button>
                              )}
                            </li>
                          );
                        })}
                      </ol>
                    ) : (
                      <p className="empty">{planResult.missing.length
                        ? 'El objeto pendiente aparece en la lista de faltantes. Selecciona una variante de receta si está disponible.'
                        : 'Ya tienes todas las unidades necesarias en tu inventario.'}</p>
                    )}
                  </div>

                  {buyOverrides.length > 0 && (
                    <div className="round-chips">
                      {buyOverrides.map(id => (
                        <button
                          key={id}
                          type="button"
                          className="button ghost compact"
                          onClick={() => setBuyOverrides(prev => prev.filter(entry => entry !== id))}
                        >
                          Comprando: {itemMap.get(id)?.name ?? id} ×
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="combat-subsection">
                    <div className="section-heading">
                      <h3>Faltantes por recolectar o comprar ({fmt(planResult.missing.length)})</h3>
                      {planResult.missing.length > 0 && (
                        <button
                          type="button"
                          className="button ghost compact"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(formatMissingShoppingList(planResult));
                              onStatus('Lista de faltantes copiada al portapapeles.');
                            } catch {
                              onStatus('No se pudo acceder al portapapeles en este navegador.');
                            }
                          }}
                        >
                          <ClipboardCopy size={14} /> Copiar faltantes
                        </button>
                      )}
                    </div>
                    {planResult.missing.length > 0 ? (
                      <div className="item-list compact-list">
                        {planResult.missing.map(item => {
                          const got = gotten.has(item.item_id);
                          return (
                            <label className={got ? 'result-item shop-row got' : 'result-item shop-row'} key={item.item_id}>
                              <input type="checkbox" checked={got} aria-label={`Ya tengo ${item.item_name}`}
                                onChange={() => setGotten(prev => { const next = new Set(prev); if (next.has(item.item_id)) next.delete(item.item_id); else next.add(item.item_id); return next; })} />
                              <div>
                                <strong className="with-icon"><ItemPicture gfxId={itemMap.get(item.item_id)?.gfx_id} size={28} />{item.item_name}</strong>
                                {item.harvest && <small>Recolectable: {formatHarvestSource(item.harvest)}</small>}
                              </div>
                              <span className="tag quote">Faltan {fmt(item.quantity)}</span>
                            </label>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="callout">
                        <p>Tienes el 100% de los materiales en tu stock para completar esta tanda.</p>
                        {planResult.steps.length > 0 && planItemId !== null && (
                          <button
                            type="button"
                            className="button primary compact"
                            disabled={applyingCraft}
                            onClick={async () => {
                              setApplyingCraft(true);
                              try {
                                const qty = Math.trunc(Number(planQuantity));
                                const nextInv = applyCraftPlanToInventory(planResult, planItemId, qty);
                                await onReplaceInventory(nextInv);
                                onStatus(`Crafteo aplicado al stock: materiales descontados y +${fmt(qty)} ${itemMap.get(planItemId)?.name ?? `Objeto ${planItemId}`}.`);
                              } catch (error) {
                                onStatus(error instanceof Error ? error.message : String(error));
                              } finally {
                                setApplyingCraft(false);
                              }
                            }}
                          >
                            Aplicar crafteo a mi stock
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {planResult.remaining.length > 0 && (
                    <div className="combat-subsection">
                      <h3>Sobrantes tras fabricar</h3>
                      <div className="round-chips">
                        {planResult.remaining.slice(0, 15).map(item => (
                          <span className="tag" key={item.item_id}>
                            {item.item_name}: {fmt(item.quantity)}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {planItemId === null && (
                <p className="empty">
                  Elige cualquier receta desde «Aprovechar mi stock», «Ruta más cómoda» o el buscador superior para generar el árbol exacto con sobrantes compartidos.
                </p>
              )}
            </div>
          )}
        </section>
      </div>
      )}
    </div>
  );
}
