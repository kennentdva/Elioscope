'use client';

import { ArrowRight, CheckCircle2, Lightbulb } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { MobBuddy, usePortraitBase } from './wakfu-skin';
import { loadProfessionsIndex, playRoleNames, type PlayRole, type ProfessionsIndex } from './builder-data';
import { guideSteps, type GuideInput, type GuideStep } from './guide-logic';
import { findInventoryOpportunities, mergePrices } from './professions-logic';
import { BREED_NAMES, WakfuClassPortrait } from './wakfu-icons';


/** «¿Qué hago ahora?»: the player's next steps, each with a button to the right place. */
export function GuidePanel({ input, title, sex, inventory, knownPrices, craftPrices, onGo }: {
  /** Character sex for the portrait (0 male, 1 female). */
  sex?: 0 | 1;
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

  const portraitBase = usePortraitBase();
  const steps = guideSteps({ ...input, ...crafting });
  const roles = input.roles.map(role => playRoleNames[role as PlayRole] ?? role).join(', ');
  const [openId, setOpenId] = useState<string | null>(null);
  const open = steps.find(step => step.id === openId) ?? steps[0];
  const groups = ([1, 2, 3] as const).map(priority => ({ priority, steps: steps.filter(step => step.priority === priority) }))
    .filter(group => group.steps.length);
  return (
    <section className="wk-book" aria-labelledby="guide-title">
      <BookCorners />
      <div className="wk-page wk-page-left">
        <header className="wk-book-head">
          {input.job ? <span className="wk-portrait"><WakfuClassPortrait breedId={input.job} sex={sex ?? 0} base={portraitBase} size={64} /></span> : <Lightbulb size={36} aria-hidden="true" />}
          <div>
            <h2 id="guide-title">¿Qué hago ahora?</h2>
            <p>{input.job
              ? `${title} · ${BREED_NAMES[input.job] ?? 'Clase'} nivel ${input.level}${roles ? ` · ${roles}` : ''}`
              : 'Empieza por decirle a Elioscope quién es tu personaje.'}</p>
          </div>
        </header>
        {groups.map(group => (
          <div key={group.priority} className="wk-quest-group">
            <h3>{questGroupLabel[group.priority]}</h3>
            <ul>
              {group.steps.map(step => (
                <li key={step.id}>
                  <button type="button" className="wk-quest" aria-pressed={open?.id === step.id} onClick={() => setOpenId(step.id)}>
                    <span className="wk-quest-mark" data-priority={step.priority} aria-hidden="true">{step.priority === 1 ? '!' : '?'}</span>
                    <span><strong>{step.title}</strong></span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {!steps.length && <p className="wk-ink-note">No tienes misiones pendientes.</p>}
      </div>
      <div className="wk-page wk-page-right">
        {open ? (
          <article className="wk-quest-detail" aria-live="polite">
            <p className="wk-quest-kind">{questGroupLabel[open.priority]}</p>
            <h3>{open.title}</h3>
            <div className="wk-objective">
              <span className="wk-check" aria-hidden="true" />
              <p>{open.detail}</p>
            </div>
            {open.action && (
              <button type="button" className="wk-book-button" onClick={() => onGo(open.action!)}>
                {open.action.label} <ArrowRight size={14} />
              </button>
            )}
          </article>
        ) : (
          <article className="wk-quest-detail">
            <h3><CheckCircle2 size={20} aria-hidden="true" /> Tu build está al día</h3>
            <p>Juega con Elioscope abierto: el Diario y la sesión de farmeo te dirán cómo te va.</p>
          </article>
        )}
        <div className="wk-page-foot">
          <MobBuddy seed={steps.length * 31 + (input.level || 1)} size={64} count={2} />
          <p>La guía se basa en tu build activa, tu inventario y tu diario. Cambia de build en el Constructor para ver la de otro personaje.</p>
        </div>
      </div>
    </section>
  );
}

const questGroupLabel: Record<GuideStep['priority'], string> = { 1: 'Misiones principales', 2: 'Misiones secundarias', 3: 'Cuando tengas tiempo' };

/** The book's metal corners with a cog, drawn for Elioscope (not taken from the game). */
function BookCorners() {
  const corner = (
    <svg viewBox="0 0 60 60" aria-hidden="true">
      <path d="M4 4h40l-8 8H12v24l-8 8z" className="wk-corner-plate" />
      <g transform="translate(16 16)" className="wk-corner-cog">
        <circle r="9.5" />
        {Array.from({ length: 8 }, (_, i) => <rect key={i} x="-2.2" y="-13" width="4.4" height="5" rx="1" transform={`rotate(${i * 45})`} />)}
        <circle r="3.6" className="wk-corner-hole" />
      </g>
    </svg>
  );
  return (
    <>
      {(['tl', 'tr', 'bl', 'br'] as const).map(at => <span key={at} className={`wk-corner wk-corner-${at}`}>{corner}</span>)}
    </>
  );
}
