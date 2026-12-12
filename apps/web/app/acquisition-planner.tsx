'use client';

import { PackageSearch } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { acquisitionPlan, type PlanBuild } from './acquisition-logic';
import { loadProfessionsIndex, type ProfessionsIndex } from './builder-data';
import { useDropIndex, type OriginContext } from './item-origin';
import { pieceOrigin, pieceOriginLabels, type PieceOrigin } from './item-origin-logic';
import { usePersistedState } from './persisted-state';

let professionsPromise: Promise<ProfessionsIndex | null> | null = null;

/**
 * Builds › «Qué me falta para varias builds»: every piece of the chosen builds that the player
 * does not hold yet, grouped by how to get it (as on the build's own «De dónde sale»).
 * Recipes and the drop table load only when the panel is opened.
 */
export function AcquisitionPlanner({ builds, name, ctx, icon }: {
  builds: PlanBuild[];
  name: (id: number) => string;
  ctx: OriginContext;
  icon?: (id: number) => ReactNode;
}) {
  const [open, setOpen] = usePersistedState('acq.open', false);
  const [chosen, setChosen] = usePersistedState<string[]>('acq.builds', []);
  const picked = useMemo(() => builds.filter(build => chosen.includes(build.id)), [builds, chosen]);
  return (
    <details className="panel acquisition-planner" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
      <summary><PackageSearch size={16} aria-hidden="true" /> Qué me falta para varias builds</summary>
      {open && <PlannerBody builds={builds} picked={picked} chosen={chosen} setChosen={setChosen} name={name} ctx={ctx} icon={icon} />}
    </details>
  );
}

function PlannerBody({ builds, picked, chosen, setChosen, name, ctx, icon }: {
  builds: PlanBuild[]; picked: PlanBuild[]; chosen: string[]; setChosen: (next: string[]) => void;
  name: (id: number) => string; ctx: OriginContext; icon?: (id: number) => ReactNode;
}) {
  const drops = useDropIndex();
  const [professions, setProfessions] = useState<ProfessionsIndex | null>(null);
  useEffect(() => {
    let live = true;
    professionsPromise ??= loadProfessionsIndex().catch(() => { professionsPromise = null; return null; });
    void professionsPromise.then(index => { if (live) setProfessions(index); });
    return () => { live = false; };
  }, []);
  const plan = useMemo(() => {
    const recipesOf = new Map<number, NonNullable<ProfessionsIndex>['recipes']>();
    for (const recipe of professions?.recipes ?? []) recipesOf.set(recipe.result_id, [...(recipesOf.get(recipe.result_id) ?? []), recipe]);
    const owned = (id: number) => ctx.holders(id).reduce((sum, holder) => sum + holder.count, 0);
    return acquisitionPlan(picked, owned,
      id => pieceOrigin({ owned: 0, recipes: recipesOf.get(id) ?? [], jobLevels: ctx.jobLevels, inventory: ctx.inventory, drop: drops?.get(id), price: ctx.prices.get(id) }) as Exclude<PieceOrigin, 'owned'>,
      name);
  }, [picked, professions, drops, ctx, name]);
  const toggle = (id: string) => setChosen(chosen.includes(id) ? chosen.filter(entry => entry !== id) : [...chosen, id]);
  return (
    <div className="acquisition-body">
      <div className="chip-row" role="group" aria-label="Builds a reunir">
        {builds.map(build => (
          <button key={build.id} type="button" className="chip" aria-pressed={chosen.includes(build.id)} onClick={() => toggle(build.id)}>{build.title}</button>
        ))}
      </div>
      {!picked.length ? <p className="hint">Elige una o varias builds para ver juntas todas las piezas que te faltan.</p> : (
        <>
          <p className="acquisition-summary" role="status">
            {plan.missing ? <>Te faltan <b>{plan.missing}</b> piezas{plan.owned ? <> · ya tienes {plan.owned}</> : null}.</> : 'Ya tienes todas las piezas de estas builds.'}
            {(!professions || !drops) && <small> Cargando recetas y botín…</small>}
          </p>
          {plan.groups.map(group => (
            <section key={group.origin} className="acquisition-group" data-origin={group.origin}>
              <h3>{pieceOriginLabels[group.origin]} <small>({group.items.length})</small></h3>
              <ul>
                {group.items.map(item => (
                  <li key={item.id}>
                    {icon && <span className="build-origin-icon">{icon(item.id)}</span>}
                    <span>{item.name}<small> · {item.builds.join(', ')}</small></span>
                    <b>{item.needed - item.owned > 1 ? `×${item.needed - item.owned}` : ''}{item.owned ? <small> (tienes {item.owned})</small> : null}</b>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
