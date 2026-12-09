'use client';

import { ArrowRight, CheckCircle2, Lightbulb } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { loadProfessionsIndex, playRoleNames, type PlayRole, type ProfessionsIndex } from './builder-data';
import { guideSteps, type GuideInput, type GuideStep } from './guide-logic';
import { findInventoryOpportunities, mergePrices } from './professions-logic';
import { BREED_NAMES, WakfuBreedIcon } from './wakfu-icons';

const priorityLabel: Record<GuideStep['priority'], string> = { 1: 'Primero', 2: 'Vale la pena', 3: 'Cuando puedas' };

/** «¿Qué hago ahora?»: the player's next steps, each with a button to the right place. */
export function GuidePanel({ input, title, inventory, knownPrices, craftPrices, onGo }: {
  input: Omit<GuideInput, 'readyRecipes' | 'bestProfit'>;
  title: string;
  inventory: Record<number, number>;
  knownPrices: ReadonlyMap<number, number>;
  craftPrices?: Record<number, number>;
  onGo: (action: NonNullable<GuideStep['action']>) => void;
}) {
  // Recipes ready with the stock (and the most profitable one) need the jobs index.
  const [professions, setProfessions] = useState<ProfessionsIndex | null>(null);
  const hasStock = Object.values(inventory).some(quantity => quantity > 0);
  const jobsKnown = Object.values(input.jobLevels).some(level => level > 0);
  useEffect(() => {
    if (!hasStock || !jobsKnown || professions) return;
    let active = true;
    loadProfessionsIndex().then(index => { if (active) setProfessions(index); }).catch(() => {});
    return () => { active = false; };
  }, [hasStock, jobsKnown, professions]);
  const crafting = useMemo(() => {
    if (!professions) return {};
    const prices = mergePrices(knownPrices, craftPrices);
    const found = findInventoryOpportunities(professions, input.jobLevels, inventory, { prices, sortBy: 'profit', limit: 1 });
    const best = found.readyNow[0];
    const earn = best?.profit?.profit;
    return {
      readyRecipes: found.totalReady,
      bestProfit: best && earn && earn > 0 ? { name: best.resultName, kamas: earn * best.craftableBatches } : null,
    };
  }, [professions, knownPrices, craftPrices, input.jobLevels, inventory]);

  const steps = guideSteps({ ...input, ...crafting });
  const roles = input.roles.map(role => playRoleNames[role as PlayRole] ?? role).join(', ');
  return (
    <section className="panel guide-panel" aria-labelledby="guide-title">
      <div className="guide-head">
        {input.job ? <WakfuBreedIcon breedId={input.job} size={44} /> : <Lightbulb size={36} aria-hidden="true" />}
        <div>
          <h2 id="guide-title">¿Qué hago ahora?</h2>
          <p>{input.job
            ? `${title} · ${BREED_NAMES[input.job] ?? 'Clase'} nivel ${input.level}${roles ? ` · ${roles}` : ''}`
            : 'Empieza por decirle a Elioscope quién es tu personaje.'}</p>
        </div>
      </div>
      {steps.length ? (
        <ol className="guide-steps">
          {steps.map(step => (
            <li key={step.id} className="guide-step" data-priority={step.priority}>
              <span className="guide-priority">{priorityLabel[step.priority]}</span>
              <div>
                <strong>{step.title}</strong>
                <p>{step.detail}</p>
              </div>
              {step.action && (
                <button type="button" className={`button ${step.priority === 1 ? 'primary' : 'secondary'} compact`} onClick={() => onGo(step.action!)}>
                  {step.action.label} <ArrowRight size={13} />
                </button>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="guide-done"><CheckCircle2 size={18} aria-hidden="true" /> Tu build está al día. Juega con Elioscope abierto: el Diario y la sesión de farmeo te dirán cómo te va.</p>
      )}
      <p className="sheet-note">La guía se basa en tu build activa, tu inventario y tu diario. Cambia de build en el Constructor para ver la de otro personaje.</p>
    </section>
  );
}
