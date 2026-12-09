'use client';

import { ArrowDownUp, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, RotateCcw, Search } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { ItemPicture } from './armory';
import type { ProfessionItem, ProfessionsIndex } from './builder-data';
import { useDropIndex } from './item-origin';
import { inventoryScopeLabels, inventoryScopes, type InventoryScope } from './characters-logic';
import { jobHarvestRows, jobMonsterResources, jobRecipeRows, jobsByLevel, paginate, type JobFilters } from './job-window-logic';
import { PROFESSIONS, xpBandLabels, type CraftBonuses } from './professions-logic';
import { WakfuJobIcon } from './wakfu-icons';

const fmt = (value: number) => value.toLocaleString('es');
const SORTS: NonNullable<JobFilters['sort']>[] = ['level-asc', 'level-desc', 'xp-desc'];
const sortLabels: Record<NonNullable<JobFilters['sort']>, string> = { 'level-asc': 'Nivel ▲', 'level-desc': 'Nivel ▼', 'xp-desc': 'Más XP' };

/** An ingredient as in the game: icon, quantity in the corner and ✕ (none) or ! (not enough) below. */
function Ingredient({ gfxId, name, need, have, state }: { gfxId?: number; name: string; need: number; have: number; state: 'ok' | 'partial' | 'missing' }) {
  return (
    <span className="jw-ing" data-state={state} title={`${name}: necesitas ${fmt(need)}, tienes ${fmt(have)}`}>
      <span className="jw-slot"><ItemPicture gfxId={gfxId} size={30} /><b>{fmt(need)}</b></span>
      <i aria-hidden="true">{state === 'missing' ? '✕' : state === 'partial' ? '!' : ''}</i>
    </span>
  );
}

/**
 * The game's Oficios window: job list on the left (gathering and crafting), recipes or harvests on
 * the right with filters and pages. Adds the player's XP bonuses and the 1.94 XP rule.
 */
/** Drop rate 0–1 as the game shows it: «25 %», «0,5 %». */
const pct = (rate: number) => `${(rate * 100).toLocaleString('es', { maximumFractionDigits: rate < 0.01 ? 2 : 1 })} %`;

export function JobWindow({ index, jobLevels, inventory, bonuses, onSetJobLevel, bonusSlot, scope, onScope, hasCharacter, onInspect }: {
  index: ProfessionsIndex;
  jobLevels: Record<number, number>;
  inventory: Record<number, number>;
  bonuses?: CraftBonuses;
  onSetJobLevel: (jobId: number, level: number) => void;
  /** Bonus controls, shown under the job card. */
  bonusSlot?: ReactNode;
  scope?: InventoryScope;
  onScope?: (scope: InventoryScope) => void;
  hasCharacter?: boolean;
  onInspect?: (itemId: number) => void;
}) {
  const [jobId, setJobId] = useState<number>(() => PROFESSIONS.reduce((best, job) => (jobLevels[job.id] ?? 0) > (jobLevels[best] ?? 0) ? job.id : best, PROFESSIONS[0].id));
  const [tab, setTab] = useState<'recipes' | 'harvest'>('recipes');
  const [query, setQuery] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [possibleOnly, setPossibleOnly] = useState(false);
  const [sort, setSort] = useState<NonNullable<JobFilters['sort']>>('level-asc');
  const [byLevel, setByLevel] = useState(true);
  const [page, setPage] = useState(1);
  const job = PROFESSIONS.find(entry => entry.id === jobId) ?? PROFESSIONS[0];
  const level = jobLevels[job.id] ?? 0;
  const gfx = useMemo(() => new Map(index.items.map(item => [item.id, item.gfx_id])), [index]);
  const num = (text: string) => (text.trim() === '' ? undefined : Number(text));
  const recipes = useMemo(() => jobRecipeRows(index, job.id, level, inventory, bonuses, { query, min: num(min), max: num(max), possibleOnly, sort }),
    [index, job.id, level, inventory, bonuses, query, min, max, possibleOnly, sort]);
  // The Peletero gathers from monsters: its «Cultivos» are the resources monsters drop.
  const fromMonsters = job.kind === 'harvest' && !index.items.some(item => item.harvest?.[0] === job.id);
  const drops = useDropIndex();
  const harvest = useMemo((): { item: ProfessionItem; level: number; unlocked: boolean; have: number; drop?: { monsters: number; bestRate: number } }[] => job.kind !== 'harvest' ? []
    : fromMonsters ? jobMonsterResources(index, job.id, inventory, query, drops)
      : jobHarvestRows(index, job.id, level, inventory, query), [index, job, level, inventory, query, fromMonsters, drops]);
  const shown = tab === 'harvest' && job.kind === 'harvest' ? paginate(harvest, page) : paginate(recipes, page);
  const total = tab === 'harvest' && job.kind === 'harvest' ? harvest.length : recipes.length;
  const reset = () => { setQuery(''); setMin(''); setMax(''); setPossibleOnly(false); setSort('level-asc'); setPage(1); };
  const pick = (id: number) => { setJobId(id); setPage(1); if (PROFESSIONS.find(entry => entry.id === id)?.kind !== 'harvest') setTab('recipes'); };
  const list = (kind: 'harvest' | 'craft') => {
    const jobs = PROFESSIONS.filter(entry => entry.kind === kind);
    return byLevel ? jobsByLevel(jobs, jobLevels) : jobs;
  };
  return (
    <section className="jw" aria-labelledby="jw-title">
      <header className="jw-titlebar"><h2 id="jw-title">Oficios</h2></header>
      <div className="jw-body">
        <aside className="jw-side">
          <div className="jw-card">
            <WakfuJobIcon jobId={job.id} size={84} title={job.name} />
            <div className="jw-card-line">
              <strong>{job.name}</strong>
              <label className="jw-level"><span>Niv.</span>
                <input type="number" min={0} max={245} inputMode="numeric" aria-label={`Nivel de ${job.name}`} value={level || ''} placeholder="0"
                  onChange={event => onSetJobLevel(job.id, Math.max(0, Math.min(245, Math.trunc(Number(event.target.value) || 0))))} />
              </label>
            </div>
            <span className="jw-bar" aria-hidden="true"><span style={{ width: `${Math.round(level / 245 * 100)}%` }} /></span>
            {bonusSlot}
          </div>
          <div className="jw-jobs">
            {(['harvest', 'craft'] as const).map(kind => (
              <div key={kind}>
                <h3>{kind === 'harvest' ? 'Oficios de recolección' : 'Oficios de artesanía'}</h3>
                {list(kind).map(entry => (
                  <button key={entry.id} type="button" className="jw-job" aria-pressed={entry.id === job.id} onClick={() => pick(entry.id)}>
                    <WakfuJobIcon jobId={entry.id} size={30} />
                    <span><strong>{entry.name}</strong><small>Niv. {jobLevels[entry.id] ?? 0}</small></span>
                  </button>
                ))}
              </div>
            ))}
          </div>
          <label className="jw-check jw-side-foot"><input type="checkbox" checked={byLevel} onChange={event => setByLevel(event.target.checked)} /> Ordenar por nivel</label>
        </aside>
        <div className="jw-main">
          <div className="jw-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'recipes'} onClick={() => { setTab('recipes'); setPage(1); }}>Recetas</button>
            <button type="button" role="tab" aria-selected={tab === 'harvest'} disabled={job.kind !== 'harvest'}
              title={job.kind !== 'harvest' ? 'Solo los oficios de recolección tienen cultivos' : undefined}
              onClick={() => { setTab('harvest'); setPage(1); }}>Cultivos</button>
          </div>
          <div className="jw-tools">
            <label className="jw-search"><Search size={14} aria-hidden="true" />
              <input type="search" placeholder="Buscar" aria-label="Buscar receta" value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} /></label>
            {tab === 'recipes' && <>
              <span className="jw-range">Niv.
                <input type="number" min={1} max={245} placeholder="Mín" aria-label="Nivel mínimo" value={min} onChange={event => { setMin(event.target.value); setPage(1); }} /> a
                <input type="number" min={1} max={245} placeholder="Máx" aria-label="Nivel máximo" value={max} onChange={event => { setMax(event.target.value); setPage(1); }} />
              </span>
              <label className="jw-check"><input type="checkbox" checked={possibleOnly} onChange={event => { setPossibleOnly(event.target.checked); setPage(1); }} /> Recetas posibles</label>
              {hasCharacter && onScope && (
                <select className="jw-scope" aria-label="Qué cuenta como «tengo»" title="Qué stock cuenta para «Recetas posibles»" value={scope ?? 'character'}
                  onChange={event => onScope(event.target.value as InventoryScope)}>
                  {inventoryScopes.map(id => <option key={id} value={id}>{inventoryScopeLabels[id]}</option>)}
                </select>
              )}
              <button type="button" className="jw-icon" title={`Orden: ${sortLabels[sort]}`} aria-label={`Cambiar orden (${sortLabels[sort]})`}
                onClick={() => setSort(SORTS[(SORTS.indexOf(sort) + 1) % SORTS.length])}><ArrowDownUp size={15} /></button>
            </>}
            <button type="button" className="jw-icon" title="Quitar filtros" aria-label="Quitar filtros" onClick={reset}><RotateCcw size={15} /></button>
          </div>
          {tab === 'recipes' ? (
            <table className="jw-table">
              <thead><tr><th scope="col">Niv.{sort === 'level-asc' ? ' ▲' : sort === 'level-desc' ? ' ▼' : ''}</th><th scope="col" colSpan={2}>Nombre</th><th scope="col">Ingredientes</th><th scope="col">XP{bonuses && (bonuses.guild || bonuses.booster || bonuses.potion || bonuses.extra) ? ' con bonos' : ''}</th></tr></thead>
              <tbody>
                {(shown.rows as typeof recipes).map(row => (
                  <tr key={row.recipe.id} data-possible={row.possible || undefined}>
                    <td className="jw-lvl">{row.recipe.level}</td>
                    <td className="jw-result">
                      <button type="button" className="jw-slot jw-slot-big" data-rarity={row.result?.rarity} title={`¿Dónde se usa ${row.name}?`}
                        onClick={() => onInspect?.(row.recipe.result_id)}>
                        <ItemPicture gfxId={row.result?.gfx_id} size={44} />{row.recipe.result_qty > 1 && <b>{row.recipe.result_qty}</b>}
                      </button>
                    </td>
                    <td className="jw-name">{row.name}</td>
                    <td><span className="jw-ings">{row.ingredients.map(ing => (
                      <Ingredient key={ing.id} gfxId={gfx.get(ing.id)} name={ing.item?.name ?? `Objeto ${ing.id}`} need={ing.need} have={ing.have} state={ing.state} />
                    ))}</span></td>
                    <td className="jw-xp" data-band={row.band} title={xpBandLabels[row.band]}>{fmt(row.xp)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="jw-table">
              <thead><tr><th scope="col">Niv.</th><th scope="col" colSpan={2}>{fromMonsters ? 'Recurso de monstruo' : 'Recurso'}</th><th scope="col">Tienes</th></tr></thead>
              <tbody>
                {(shown.rows as typeof harvest).map(row => (
                  <tr key={row.item.id} data-locked={!row.unlocked || undefined}>
                    <td className="jw-lvl">{row.level}</td>
                    <td className="jw-result"><span className="jw-slot jw-slot-big" data-rarity={row.item.rarity}><ItemPicture gfxId={row.item.gfx_id} size={44} /></span></td>
                    <td className="jw-name">{row.item.name}{!row.unlocked && <small> · a nivel {row.level}</small>}
                      {row.drop && <small className="jw-drop"> · lo sueltan {row.drop.monsters} monstruo{row.drop.monsters === 1 ? '' : 's'}, hasta un {pct(row.drop.bestRate)}</small>}</td>
                    <td className="jw-xp">{fmt(row.have)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {!total && <p className="jw-empty">No hay {tab === 'recipes' ? 'recetas' : 'cultivos'} con estos filtros.</p>}
          <footer className="jw-foot">
            <strong>{fmt(total)} resultados</strong>
            <nav className="jw-pages" aria-label="Páginas">
              <button type="button" aria-label="Primera página" disabled={shown.page <= 1} onClick={() => setPage(1)}><ChevronsLeft size={16} /></button>
              <button type="button" aria-label="Página anterior" disabled={shown.page <= 1} onClick={() => setPage(shown.page - 1)}><ChevronLeft size={16} /></button>
              <span>{shown.page} / {shown.pages}</span>
              <button type="button" aria-label="Página siguiente" disabled={shown.page >= shown.pages} onClick={() => setPage(shown.page + 1)}><ChevronRight size={16} /></button>
              <button type="button" aria-label="Última página" disabled={shown.page >= shown.pages} onClick={() => setPage(shown.pages)}><ChevronsRight size={16} /></button>
            </nav>
          </footer>
        </div>
      </div>
    </section>
  );
}
